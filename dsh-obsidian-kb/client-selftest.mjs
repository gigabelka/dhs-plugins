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

const hooks = { list: [], index: 0 }
const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children } }
  },
  useState(initial) {
    const slot = hooks.index++
    if (!(slot in hooks.list)) hooks.list[slot] = typeof initial === 'function' ? initial() : initial
    return [hooks.list[slot], value => { hooks.list[slot] = typeof value === 'function' ? value(hooks.list[slot]) : value }]
  },
  useEffect() {},
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
}

let definition = null
globalThis.window = {
  __ModuleLoader__: { load(value) { definition = value } },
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
const usage = registered.find(entry => entry.options.id === 'obsidian-kb.usage').component
const searchView = registered.find(entry => entry.options.key === 'kb_search').component
const readView = registered.find(entry => entry.options.key === 'kb_read').component
assert.ok(source && usage && searchView && readView)

const t = ctx.locale.bind()

function render(component, props) {
  hooks.index = 0
  hooks.list = []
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
assert.match(offText, /под полем ввода/)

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

console.log('ok — obsidian-kb client selftest passed')
