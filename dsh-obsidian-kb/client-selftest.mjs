/**
 * Static render test of the browser half against the real locale dictionary
 * and the same metadata shape the Host writes into `meta.kb`.
 * Run with: node client-selftest.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const sourceText = readFileSync(join(here, 'client.js'), 'utf8')
const ruStart = sourceText.indexOf('    const ru = {')
const ruEnd = sourceText.indexOf('    const zh = {', ruStart)
assert.ok(ruStart > 0 && ruEnd > ruStart, 'the Russian dictionary literal is present in client.js')
const ru = new Function(`return (${sourceText.slice(ruStart + '    const ru = '.length, ruEnd).trim()})`)()

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node !== 'object') return ''
  if (node.type === 'style') return ''
  if (typeof node.type === 'function') return textOf(node.type(node.props))
  return textOf(node.props ? node.props.children : [])
}

const hooks = { list: [], index: 0, effects: null, pending: [], rerender: null }
const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children } }
  },
  useState(initial) {
    const slot = hooks.index++
    if (!(slot in hooks.list)) hooks.list[slot] = typeof initial === 'function' ? initial() : initial
    return [hooks.list[slot], value => {
      hooks.list[slot] = typeof value === 'function' ? value(hooks.list[slot]) : value
      if (hooks.rerender) hooks.rerender()
    }]
  },
  useEffect(effect, deps) {
    const slot = hooks.index++
    if (hooks.effects === null) return
    const previous = hooks.effects[slot]
    const changed = previous === undefined || deps === undefined || previous.deps === undefined
      || deps.length !== previous.deps.length || deps.some((value, index) => !Object.is(value, previous.deps[index]))
    if (!changed) return
    if (previous?.cleanup) previous.cleanup()
    const record = { deps, cleanup: null }
    hooks.effects[slot] = record
    hooks.pending.push(() => { record.cleanup = effect() })
  },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
  useRef(initial) {
    const slot = hooks.index++
    if (!(slot in hooks.list)) hooks.list[slot] = { current: initial }
    return hooks.list[slot]
  },
}

let definition = null
const storage = new Map()
globalThis.window = {
  __ModuleLoader__: { load(value) { definition = value } },
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null },
    setItem(key, value) { storage.set(key, String(value)) },
  },
}
await import('./client.js')
assert.equal(definition.id, '@local/dsh-obsidian-kb')
const plugin = definition.factory(name => {
  assert.equal(name, 'react')
  return React
})

const registered = []
const ctx = {
  effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {} },
  locale: {
    register() { return () => {} },
    bind() { return (key, params) => { let value = ru[key] ?? key; for (const [k, v] of Object.entries(params ?? {})) value = value.split(`{${k}}`).join(String(v)); return value } },
  },
  slots: {
    inject(_name, callback) { callback(); return () => {} },
    register(options, component) { registered.push({ options, component }); return () => {} },
  },
}
plugin.apply(ctx)
assert.equal(registered.length, 4)
const source = registered.find(entry => entry.options.id === 'obsidian-kb.source').component
assert.equal(registered.find(entry => entry.options.id === 'obsidian-kb.source').options.name,
  'conversation.input.left', 'the source picker belongs to the composer tool row')
assert.equal(registered.find(entry => entry.options.id === 'obsidian-kb.source').options.order, 32)
const usage = registered.find(entry => entry.options.id === 'obsidian-kb.usage').component
const searchView = registered.find(entry => entry.options.key === 'kb_search').component
const readView = registered.find(entry => entry.options.key === 'kb_read').component
assert.ok(source && usage && searchView && readView)

const t = ctx.locale.bind()

function render(component, props) {
  hooks.index = 0
  hooks.list = []
  hooks.effects = null
  hooks.rerender = null
  return textOf(component({ t, ...props }))
}

const searchOkMeta = {
  kb: {
    kind: 'search', status: 'ok', query: 'Records C#', sources: ['CSharp and .NET'],
    hits: [{ title: 'Records', source: 'CSharp and .NET', path: 'CSharp/08.11 - Records.md', snippet: 'Records — неизменяемый тип…' }],
  },
}
const readOkMeta = {
  kb: { kind: 'read', status: 'ok', path: 'CSharp/08.11 - Records.md', title: 'Records', source: 'CSharp and .NET', from: 1, to: 30, totalLines: 287 },
}
const searchResultBlock = meta => ({ kind: 'tool-result', name: 'kb_search', meta, isError: false, content: [], subCalls: [] })
const readResultBlock = meta => ({ kind: 'tool-result', name: 'kb_read', meta, isError: false, content: [], subCalls: [] })

const searchText = render(searchView, { phase: 'result', block: searchResultBlock(searchOkMeta) })
assert.match(searchText, /Найдено в базе знаний/)
assert.match(searchText, /Records/)
assert.match(searchText, /CSharp and \.NET/)
assert.match(searchText, /Query: Records C#|Запрос: Records C#/)
assert.match(searchText, /Лучших совпадений: 1/)

const emptyText = render(searchView, {
  phase: 'result',
  block: searchResultBlock({ kb: { kind: 'search', status: 'empty', query: 'квантовая гравитация', sources: ['Web Development'], message: '' } }),
})
assert.match(emptyText, /В базе знаний нет совпадений по запросу/)
assert.match(emptyText, /квантовая гравитация/)
assert.match(emptyText, /Поиск идёт по словам/)
assert.match(emptyText, /попробуйте синонимы/)

const invalidText = render(searchView, {
  phase: 'result',
  block: searchResultBlock({ kb: { kind: 'search', status: 'invalid-query', query: 'что такое', sources: [], message: '' } }),
})
assert.match(invalidText, /Пустой запрос к базе знаний/)
assert.match(invalidText, /только служебные слова/)
assert.doesNotMatch(invalidText, /Подготовка поиска/)

const offText = render(searchView, {
  phase: 'result',
  block: searchResultBlock({ kb: { kind: 'search', status: 'disabled', query: 'Records', sources: [], message: '' } }),
})
assert.match(offText, /База знаний выключена/)
assert.match(offText, /нижней строке композера/)

const readingText = render(searchView, { phase: 'start', block: { phase: 'start', argsRaw: '{"query":"Records C#"}' } })
assert.match(readingText, /Поиск в базе знаний: Records C#/)

const readText = render(readView, { phase: 'result', block: readResultBlock(readOkMeta) })
assert.match(readText, /Из базы знаний/)
assert.match(readText, /«Records»/)
assert.match(readText, /CSharp and \.NET/)
assert.match(readText, /Строки 1–30 из 287/)

const notSelected = render(readView, {
  phase: 'result',
  block: readResultBlock({ kb: { kind: 'read', status: 'not-selected', path: 'Telegram/x.md', title: '', source: 'Telegram API', message: '' } }),
})
assert.match(notSelected, /Заметка вне выбранного источника/)
assert.match(notSelected, /В переключателе выбран другой источник/)

const toolError = render(searchView, {
  phase: 'result', block: { kind: 'tool-result', name: 'kb_search', isError: true, error: { code: 'E_FAIL', name: 'Error' }, content: [{ type: 'text', text: 'boom' }], subCalls: [] },
})
assert.match(toolError, /Ошибка базы знаний/)
assert.match(toolError, /boom/)

function snapshotOf(roots) {
  const nodes = new Map()
  roots.forEach((root, index) => nodes.set(`k${index}`, { kind: 'tool-call', data: { root } }))
  const rest = { kind: 'assistant-step', data: {} }
  return {
    locations: { getTurn: turn => (turn === 1 ? [...nodes.keys(), 'assistant'] : []) },
    nodes: { get: key => (key === 'assistant' ? rest : nodes.get(key)) },
  }
}

const badge = (roots, turn = 1) => render(usage, {
  turn: { turn },
  useChat: selector => selector(snapshotOf(roots)),
})

const used = badge([searchResultBlock(searchOkMeta), readResultBlock(readOkMeta)])
assert.match(used, /Прочитана заметка из базы знаний: CSharp and \.NET/)
assert.match(used, /«Records»/)

const found = badge([{ ...searchResultBlock(searchOkMeta), name: 'kb_search' }])
assert.match(found, /Поиск по базе знаний нашёл материалы: CSharp and \.NET/)

const noHits = badge([{ ...searchResultBlock({ kb: { kind: 'search', status: 'empty', query: 'x', sources: [], message: '' } }) }])
assert.match(noHits, /База знаний: по этому запросу совпадений нет/)

const wasOff = badge([{ ...searchResultBlock({ kb: { kind: 'search', status: 'disabled', query: 'x', sources: [], message: '' } }) }])
assert.match(wasOff, /База знаний выключена/)

const plain = badge([{ kind: 'assistant-step', data: {} }])
assert.match(plain, /База знаний в этом ответе не использовалась/)
assert.doesNotMatch(plain, /Прочитана заметка из базы знаний:/)

// A PTC program's child kb call is nested in subCalls of the program result.
const nestedProgram = {
  kind: 'tool-result', name: 'run_code', isError: false, meta: {}, content: [],
  subCalls: [{ kind: 'tool-result', name: 'kb_read', isError: false, meta: readOkMeta, content: [], subCalls: [] }],
}
const nested = badge([nestedProgram])
assert.match(nested, /Прочитана заметка из базы знаний: CSharp and \.NET/)

// The badge reports the real number of matched notes even though only four
// titles fit in the compact line.
const sixHits = {
  kb: {
    kind: 'search', status: 'ok', query: 'async', sources: ['Web Development'],
    hits: Array.from({ length: 6 }, (_, index) => ({
      title: `Заметка ${index + 1}`, source: 'Web Development', path: `Web/${index + 1}.md`, snippet: '…',
    })),
  },
}
const many = badge([searchResultBlock(sixHits)])
assert.match(many, /Заметок: 6 —/)
assert.match(many, /«Заметка 1», «Заметка 2», «Заметка 3», «Заметка 4»…/)

// A settled call without presentation metadata still counts as a KB call,
// but a search call in a different turn does not leak into this turn.
const noMeta = badge([{ kind: 'tool-result', name: 'kb_search', isError: false, meta: undefined, content: [], subCalls: [] }])
assert.match(noMeta, /Не удалось обратиться к базе знаний/)
assert.match(badge([searchResultBlock(searchOkMeta)], 2), /База знаний в этом ответе не использовалась/)

function findNode(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const child of node.props?.children ?? []) {
    const found = findNode(child, predicate)
    if (found) return found
  }
  return null
}

/**
 * Mount the real SourcePicker with enough hook scheduling to run its async
 * state load and click-driven popover updates. The fake Host mirrors the real
 * per-session state contract.
 */
async function mountSourcePicker(sessionId) {
  hooks.index = 0
  hooks.list = []
  hooks.effects = []
  hooks.pending = []
  let scheduled = false
  let tree = null
  let unmounted = false
  const settle = () => new Promise(resolve => setImmediate(resolve))
  const renderOnce = () => {
    if (unmounted) return
    scheduled = false
    hooks.index = 0
    hooks.pending = []
    tree = source({ sessionId, t })
    const pendingEffects = hooks.pending
    hooks.pending = []
    for (const run of pendingEffects) run()
  }
  hooks.rerender = () => {
    if (scheduled || unmounted) return
    scheduled = true
    queueMicrotask(renderOnce)
  }
  renderOnce()
  await settle()
  await settle()
  return {
    get tree() { return tree },
    async act(action) {
      action()
      await settle()
      await settle()
    },
    unmount() {
      if (unmounted) return
      unmounted = true
      hooks.rerender = null
      for (const effect of hooks.effects) {
        if (effect?.cleanup) effect.cleanup()
      }
    },
  }
}

const sources = [
  { id: 'vault:CSharp', label: 'CSharp and .NET', count: 552 },
  { id: 'vault:Web', label: 'Web Development', count: 271 },
]
const hostSelections = new Map()
const fetchCalls = []
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body)
  fetchCalls.push({ url, body })
  if (url === '/api/dsh-obsidian-kb/state') {
    const explicit = hostSelections.has(body.sessionId)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true, available: true, error: '', sources, total: 823,
        selection: hostSelections.get(body.sessionId) ?? 'off', explicit,
      }),
    }
  }
  if (url === '/api/dsh-obsidian-kb/select') {
    hostSelections.set(body.sessionId, body.selection)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true, available: true, error: '', sources, total: 823,
        selection: body.selection, explicit: true,
      }),
    }
  }
  throw new Error(`unexpected URL: ${url}`)
}

storage.clear()
hostSelections.clear()
fetchCalls.length = 0

// A brand-new interactive session starts collapsed, off, and makes that
// default explicit without rendering the old under-composer dock.
const fresh = await mountSourcePicker('session-default-off')
const freshTrigger = () => findNode(fresh.tree, node => node.props?.className === 'dsh-okb-trigger')
assert.ok(freshTrigger(), 'the source picker icon is rendered')
assert.equal(freshTrigger().props['data-active'], 'false', 'a new session defaults to not using the knowledge base')
assert.equal(freshTrigger().props['aria-expanded'], false, 'the source popover starts closed')
assert.match(textOf(findNode(fresh.tree, node => node.props?.role === 'tooltip')), /База знаний выключена/)
assert.equal(findNode(fresh.tree, node => node.props?.role === 'dialog'), null, 'no popover is rendered while closed')
assert.deepEqual(fetchCalls.map(call => call.url), [
  '/api/dsh-obsidian-kb/state',
  '/api/dsh-obsidian-kb/select',
])
assert.equal(fetchCalls[1].body.selection, 'off', 'the picker makes its off default explicit')
assert.equal(storage.get('dsh-obsidian-kb:selection:session-default-off'), 'off')

// The icon opens a labelled popover with one radio per source; the off option
// is selected. Choosing another source persists it and closes the popover.
await fresh.act(() => freshTrigger().props.onClick())
assert.equal(freshTrigger().props['aria-expanded'], true, 'clicking the icon opens the source popover')
const freshDialog = findNode(fresh.tree, node => node.props?.role === 'dialog')
assert.ok(freshDialog, 'the source popover is rendered')
assert.equal(freshDialog.props['aria-label'], 'Источник базы знаний')
assert.equal(findNode(fresh.tree, node => node.type === 'input' && node.props.value === 'off').props.checked, true)
assert.equal(findNode(fresh.tree, node => node.type === 'input' && node.props.value === 'all').props.checked, false)
assert.match(textOf(freshDialog), /Все источники · 823/)
assert.match(textOf(freshDialog), /CSharp and \.NET · 552/)
assert.match(textOf(freshDialog), /Не использовать базу знаний/)
assert.match(textOf(freshDialog), /ответы без базы знаний/)
const allRadio = findNode(fresh.tree, node => node.type === 'input' && node.props.value === 'all')
await fresh.act(() => allRadio.props.onChange())
assert.equal(hostSelections.get('session-default-off'), 'all', 'choosing all sources sends the selection to the Host')
assert.equal(storage.get('dsh-obsidian-kb:selection:session-default-off'), 'all')
assert.equal(freshTrigger().props['data-active'], 'true', 'the icon becomes active after choosing a source')
assert.equal(freshTrigger().props['aria-expanded'], false, 'choosing a source closes the popover')
assert.equal(findNode(fresh.tree, node => node.props?.role === 'dialog'), null)
assert.match(textOf(findNode(fresh.tree, node => node.props?.role === 'tooltip')), /все источники · 823/)
fresh.unmount()

// A previously cached choice for the same session is still restored when the
// Host has no explicit record for it (for example after the state file reset).
storage.set('dsh-obsidian-kb:selection:session-cached-all', 'all')
fetchCalls.length = 0
const cached = await mountSourcePicker('session-cached-all')
const cachedTrigger = findNode(cached.tree, node => node.props?.className === 'dsh-okb-trigger')
assert.equal(cachedTrigger.props['data-active'], 'true', 'the cached choice is restored into the icon state')
await cached.act(() => cachedTrigger.props.onClick())
assert.equal(findNode(cached.tree, node => node.type === 'input' && node.props.value === 'all').props.checked, true)
assert.equal(hostSelections.get('session-cached-all'), 'all')
assert.deepEqual(fetchCalls.map(call => call.url), [
  '/api/dsh-obsidian-kb/state',
  '/api/dsh-obsidian-kb/select',
])
cached.unmount()

// One session enabling all sources must not change another new session's default.
hostSelections.set('session-enabled', 'all')
storage.set('dsh-obsidian-kb:selection:session-enabled', 'all')
fetchCalls.length = 0
const separate = await mountSourcePicker('session-separate-off')
const separateTrigger = findNode(separate.tree, node => node.props?.className === 'dsh-okb-trigger')
assert.equal(separateTrigger.props['data-active'], 'false', 'another new session still defaults to off')
await separate.act(() => separateTrigger.props.onClick())
assert.equal(findNode(separate.tree, node => node.type === 'input' && node.props.value === 'off').props.checked, true)
separate.unmount()

console.log('ok — obsidian-kb client selftest passed')
