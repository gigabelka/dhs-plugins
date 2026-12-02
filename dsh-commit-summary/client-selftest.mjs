/**
 * Browser-half checks without a browser: a tiny module-loader and hook stand-in
 * runs the real client.js, renders the panel, and drives its button against a
 * fake `commands` Remote. Run with `node client-selftest.mjs`.
 */
import assert from 'node:assert/strict'

// Force the no-clipboard branch so the copy fallback is deterministic.
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })

const modules = new Map()
globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      modules.set(spec.id, spec)
    },
  },
}

/** Minimal hook store: one slot per call, in call order, persisted across renders. */
const store = []
let cursor = 0

const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.length > 1 ? children : children[0] } }
  },
  useState(initial) {
    const index = cursor
    cursor += 1
    if (!(index in store)) store[index] = typeof initial === 'function' ? initial() : initial
    const set = (value) => {
      store[index] = typeof value === 'function' ? value(store[index]) : value
    }
    return [store[index], set]
  },
  useRef(initial) {
    const index = cursor
    cursor += 1
    if (!(index in store)) store[index] = { current: initial }
    return store[index]
  },
  useEffect() {
    cursor += 1
  },
}

await import('./client.js')
const spec = modules.get('@local/dsh-commit-summary')
assert.ok(spec !== undefined, 'the client module registers itself under the package name')

const plugin = spec.factory((id) => {
  if (id === 'react') return React
  throw new Error(`unexpected module ${id}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote'])

/** A context stub that records slot registrations and locale dictionaries. */
function makeClientContext(commands) {
  const slots = []
  const locales = []
  const ctx = {
    slots: {
      inject(key, create) {
        create()
        return () => {}
      },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    locale: {
      register(ns, locale, dictionary) {
        locales.push({ ns, locale, dictionary })
        return () => {}
      },
      bind() {
        return (key) => locales.find((entry) => entry.locale === 'en')?.dictionary[key] || key
      },
    },
    remote: { commands },
    get() {
      return undefined
    },
    effect(create) {
      const disposer = create()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
  }
  return { ctx, slots, locales }
}

/** Render one component element with the hook store reset. */
function render(component, props) {
  cursor = 0
  return component(props)
}

/** Find the first element matching a predicate. */
function find(node, predicate) {
  if (node === null || node === undefined) return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, predicate)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (typeof node !== 'object') return undefined
  if (predicate(node)) return node
  return find(node.props ? node.props.children : undefined, predicate)
}

/** Flatten the visible text of a tree. */
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node !== 'object') return ''
  return textOf(node.props ? node.props.children : undefined)
}



/** Resolve the main-panel component registered by the plugin. */
function panelOf(slots) {
  const main = slots.find((entry) => entry.options.name === 'main')
  assert.ok(main !== undefined, 'the plugin registers a main page')
  return main.component
}

const sessionSnapshot = {
  ids: ['s-1'],
  byId: { 's-1': { id: 's-1', cwd: 'C:\\proj', retainedBy: { mainView: 1 } } },
}
const props = {
  t: (key) => key,
  useSessions: (selector) => selector(sessionSnapshot),
}

// 1. Registration: one sidebar entry, one main page, three dictionaries.
{
  const { ctx, slots, locales } = makeClientContext({
    async execute() {
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: 'Добавлен плагин' } } }
    },
  })
  store.length = 0
  plugin.apply(ctx)
  assert.equal(slots.length, 2, 'the plugin registers a sidebar entry and a page')
  const sidebar = slots.find((entry) => entry.options.name === 'sidebar.panellist')
  assert.equal(sidebar.options.id, 'commit-summary')
  assert.equal(sidebar.options.order, 24)
  assert.equal(sidebar.options.label(), 'Commit summary')
  assert.deepEqual(locales.map((entry) => entry.locale).sort(), ['en', 'ru', 'zh'])
  assert.equal(typeof panelOf(slots), 'function')
}

// 2. The button runs the plugin's own command and the result becomes copy-ready.
{
  let captured
  const { ctx, slots } = makeClientContext({
    async execute(sessionId, line, attachments, signal) {
      captured = { sessionId, line, attachments, signal }
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: 'Добавлен плагин\n\n(Модель недоступна: timeout)' } } }
    },
  })
  store.length = 0
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, props)
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  assert.ok(button !== undefined, 'the generate button is enabled with a session')
  await button.props.onClick()
  assert.equal(captured.sessionId, 's-1')
  assert.equal(captured.line, '/commit-summary')
  assert.deepEqual(captured.attachments, [])
  assert.ok(captured.signal instanceof AbortSignal)
  tree = render(Panel, props)
  const field = find(tree, (node) => node.type === 'textarea')
  assert.equal(field.props.value, 'Добавлен плагин')
  assert.match(textOf(tree), /Модель недоступна: timeout/u)
}

// 3. A command error is shown instead of a result.
{
  const { ctx, slots } = makeClientContext({
    async execute() {
      return { ok: true, value: { commandId: 'c1', result: { kind: 'error', text: 'commit-summary: нет активной сессии' } } }
    },
  })
  store.length = 0
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, props)
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await button.props.onClick()
  tree = render(Panel, props)
  assert.match(textOf(tree), /нет активной сессии/u)
  assert.equal(find(tree, (node) => node.type === 'textarea'), undefined)
}

// 4. A missing commands Remote is reported, not thrown.
{
  const { ctx, slots } = makeClientContext(undefined)
  store.length = 0
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, props)
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await button.props.onClick()
  tree = render(Panel, props)
  assert.match(textOf(tree), /noRemote/u)
}

// 5. Without a session the button is disabled and the panel explains why.
{
  const { ctx, slots } = makeClientContext({ async execute() {} })
  store.length = 0
  plugin.apply(ctx)
  const tree = render(panelOf(slots), { t: (key) => key, useSessions: (selector) => selector({ ids: [], byId: {} }) })
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function')
  assert.equal(button.props.disabled, true)
  assert.match(textOf(tree), /noSession/u)
}



// 6. Without a retained session the most recently active one is chosen.
{
  const snapshot = {
    ids: ['old', 'new'],
    byId: {
      old: { id: 'old', cwd: 'C:\\old', updatedAt: '2026-01-01T00:00:00Z' },
      new: { id: 'new', cwd: 'C:\\new', updatedAt: '2026-06-01T00:00:00Z' },
    },
  }
  let captured
  const { ctx, slots } = makeClientContext({
    async execute(sessionId) {
      captured = sessionId
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: 'Строка' } } }
    },
  })
  store.length = 0
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, { t: (key) => key, useSessions: (selector) => selector(snapshot) })
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await button.props.onClick()
  assert.equal(captured, 'new', 'the most recent session is described')
}


// 7. A failed Remote answer shows its reason instead of "command not registered".
{
  const { ctx, slots } = makeClientContext({
    async execute() {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Доступ к сессии закрыт' } }
    },
  })
  store.length = 0
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, props)
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await button.props.onClick()
  tree = render(Panel, props)
  assert.match(textOf(tree), /Доступ к сессии закрыт/u)
  assert.doesNotMatch(textOf(tree), /noCommand/u)
}

// 8. The described session is frozen on mount, so it cannot drift under a result.
{
  store.length = 0
  const calls = []
  const { ctx, slots } = makeClientContext({
    async execute(id) {
      calls.push(id)
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: 'Строка' } } }
    },
  })
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  render(Panel, props)
  const other = { ids: ['s-2'], byId: { 's-2': { id: 's-2', cwd: 'C:\\other' } } }
  const tree = render(Panel, { t: (key) => key, useSessions: (selector) => selector(other) })
  const button = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await button.props.onClick()
  assert.deepEqual(calls, ['s-1'], 'the session captured on mount is described')
}

// 9. Without clipboard access the panel selects the line and says so.
{
  store.length = 0
  const { ctx, slots } = makeClientContext({
    async execute() {
      return { ok: true, value: { commandId: 'c1', result: { kind: 'success', text: 'Добавлен плагин' } } }
    },
  })
  plugin.apply(ctx)
  const Panel = panelOf(slots)
  let tree = render(Panel, props)
  const runButton = find(tree, (node) => node.type === 'button' && typeof node.props.onClick === 'function' && node.props.disabled === false)
  await runButton.props.onClick()
  tree = render(Panel, props)
  const field = find(tree, (node) => node.type === 'textarea')
  let selected = false
  field.props.ref.current = { select() { selected = true } }
  const copyButton = find(tree, (node) => node.type === 'button' && node.props.children === 'copy')
  assert.ok(copyButton !== undefined, 'the copy button is rendered')
  await copyButton.props.onClick()
  assert.equal(selected, true)
  tree = render(Panel, props)
  assert.match(textOf(tree), /selectHint|Selected/u)
  assert.doesNotMatch(textOf(tree), /Copied/u)
}
console.log('client-selftest: ok')
