/**
 * Browser-half smoke checks without a browser: the real client module is
 * loaded into a tiny module-loader and hook stand-in, then its registrations
 * and the key button/tree callbacks are driven directly.
 *   node client-selftest.mjs
 */
import assert from 'node:assert/strict'

const modules = new Map()
globalThis.window = {
  __ModuleLoader__: {
    load(spec) { modules.set(spec.id, spec) },
  },
}

const React = {
  Fragment: 'Fragment',
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.length > 1 ? children : children[0] } }
  },
  useCallback(fn) { return fn },
  useRef(value) { return { current: value } },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useEffect() {},
  useLayoutEffect() {},
}

await import(`./client.js?selftest=${Date.now()}`)
const spec = modules.get('@local/dsh-workspace-explorer')
assert.ok(spec !== undefined, 'the client registers under the package name')
const plugin = spec.factory((id) => {
  if (id === 'react') return React
  throw new Error(`unexpected module request: ${id}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'])

function makeContext() {
  const dictionaries = new Map()
  const slots = []
  const tabs = []
  const opened = []
  const sidebarRight = {
    tabs: [],
    focused: [],
    toggles: 0,
    openTab(kind, options) { opened.push({ kind, options }) },
    tabsIn() { return sidebarRight.tabs },
    focus(id) { sidebarRight.focused.push(id) },
    isExpanded() { return false },
    toggleExpanded() { sidebarRight.toggles += 1 },
  }
  const ctx = {
    locale: {
      register(ns, locale, dictionary) {
        dictionaries.set(locale, dictionary)
        return () => {}
      },
      bind() {
        const dictionary = dictionaries.get('ru') || {}
        return (key, vars) => {
          let value = dictionary[key] ?? key
          for (const [name, replacement] of Object.entries(vars || {})) value = value.split(`{${name}}`).join(String(replacement))
          return value
        }
      },
    },
    sidebarRight,
    sidebarRightTabs: { register(definition) { tabs.push(definition); return () => {} } },
    slots: {
      inject(_name, factory) { return factory() },
      register(options, component) { const entry = { options, component }; slots.push(entry); return () => {} },
    },
    effect(factory) { return factory() },
  }
  return { ctx, dictionaries, slots, tabs, opened, sidebarRight }
}

function find(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, predicate)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (predicate(node)) return node
  return find(node.props?.children, predicate)
}

function collectText(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(collectText).join('')
  if (typeof node !== 'object') return ''
  return collectText(node.props?.children)
}

const { ctx, dictionaries, slots, tabs, opened, sidebarRight } = makeContext()
plugin.apply(ctx)

assert.deepEqual([...dictionaries.keys()].sort(), ['en', 'ru', 'zh'], 'three client dictionaries are registered')
assert.equal(tabs.length, 1, 'one right-sidebar tab type is registered')
assert.equal(tabs[0].kind, 'workspace-explorer')
assert.equal(tabs[0].id, '@local/dsh-workspace-explorer/editor')
assert.equal(tabs[0].priority, 'extension')
assert.equal(tabs[0].keepMounted, true)
assert.equal(tabs[0].title(), 'Проводник и редактор')

const pane = slots.find(entry => entry.options.name === 'sidebar.right.pane.tab')
assert.ok(pane, 'the editor body is registered in the keyed pane seat')
assert.equal(pane.options.key, tabs[0].id)

const opener = slots.find(entry => entry.options.name === 'conversation.session.header.utilities')
assert.ok(opener, 'the second button is registered in the header utilities list')
assert.equal(opener.options.id, 'workspace-explorer.open')
assert.equal(opener.options.order, 90)
assert.equal(opener.options.label(), 'Открыть проводник и редактор')

// Clicking the header button opens (and focuses) the dedicated tab.
const buttonTree = opener.component({ sessionId: 'session-1' })
const button = find(buttonTree, node => node.type === 'button')
assert.ok(button, 'the utility renders a button')
assert.equal(button.props['aria-label'], 'Открыть проводник и редактор')
assert.match(button.props.className, /dsh-we-corner-button/)
assert.equal(button.props['data-dsh-workspace-explorer-open'], '')
button.props.onClick()
assert.deepEqual(opened, [{ kind: 'workspace-explorer', options: undefined }])
// A second press focuses the already-open page and expands a collapsed sidebar without re-navigating it.
sidebarRight.tabs = [{ id: 'tab-1', kind: 'workspace-explorer' }]
button.props.onClick()
assert.deepEqual(sidebarRight.focused, ['tab-1'])
assert.equal(sidebarRight.toggles, 1)
assert.equal(opened.length, 1)

// The body renders the built-in navigator on the left and the empty-editor guidance on the right.
const factoryCalls = []
const navigations = []
let tabInfo = {
  tab: {
    navigation: { params: undefined },
    actions: { openTab(kind, options) { navigations.push({ kind, options }) } },
  },
}
const bodyProps = {
  sessionId: 'session-1',
  useSessions: selector => selector({ byId: { 'session-1': { cwd: 'C:/projects/demo' } } }),
  useTabInfo: () => tabInfo,
  renderFactorySlot(name, input) {
    factoryCalls.push({ name, input })
    return { type: 'factory', props: { name } }
  },
  t: ctx.locale.bind('workspaceExplorer'),
}
let tree = pane.component(bodyProps)
assert.equal(factoryCalls.length, 1)
assert.equal(factoryCalls[0].name, 'sidebar.files.navigator')
assert.equal(factoryCalls[0].input.page, true)
assert.equal(factoryCalls[0].input.useTabInfo, bodyProps.useTabInfo)
assert.equal(typeof factoryCalls[0].input.onOpen, 'function')
assert.match(collectText(tree), /Выберите файл для редактирования/)
assert.match(collectText(tree), /demo/)
assert.match(JSON.stringify(buttonTree), /dsh-we-corner-button/)

// Choosing a file sends its decoded absolute path as the page navigation target.
factoryCalls[0].input.onOpen('dsh-resource://file/session/session-1/C:/projects/demo/src/new%20file.ts')
assert.deepEqual(navigations, [{
  kind: 'workspace-explorer',
  options: { params: { path: 'C:/projects/demo/src/new file.ts' } },
}])

// With a target selected, the body shows its loading state until the Host answers.
tabInfo = {
  tab: {
    navigation: { params: { path: 'C:/projects/demo/src/new file.ts' } },
    actions: tabInfo.tab.actions,
  },
}
factoryCalls.length = 0
tree = pane.component(bodyProps)
assert.equal(factoryCalls.length, 1)
assert.match(collectText(tree), /Загружаю файл/)
assert.match(collectText(tree), /new file\.ts/)

console.log('workspace-explorer client selftest: registrations, opener and tree selection passed')
