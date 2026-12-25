/**
 * Browser-half checks without a browser: a tiny module-loader and hook
 * stand-in runs the real client.js, registers its slot entries, renders the
 * initial page, and drives the on-page switch. Run with `node client-selftest.mjs`.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const modules = new Map()
const storage = new Map()
globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      modules.set(spec.id, spec)
    },
  },
}
globalThis.localStorage = {
  getItem(key) {
    return storage.has(key) ? storage.get(key) : null
  },
  setItem(key, value) {
    storage.set(key, String(value))
  },
}

const hookStore = []
let cursor = 0

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.length > 1 ? children : children[0] } }
  },
  useState(initial) {
    const index = cursor
    cursor += 1
    if (!(index in hookStore)) hookStore[index] = typeof initial === 'function' ? initial() : initial
    const set = (value) => {
      hookStore[index] = typeof value === 'function' ? value(hookStore[index]) : value
    }
    return [hookStore[index], set]
  },
  useRef(initial) {
    const index = cursor
    cursor += 1
    if (!(index in hookStore)) hookStore[index] = { current: initial }
    return hookStore[index]
  },
  useEffect() {
    cursor += 1
  },
}

await import('./client.js')
const spec = modules.get('@local/dsh-ru-en-bridge')
assert.ok(spec !== undefined, 'the client module registers itself under the package name')

const plugin = spec.factory((id) => {
  if (id === 'react') return React
  throw new Error(`unexpected module ${id}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale'])

/** A Client context stub that records slot and locale registrations. */
function makeClientContext() {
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
    effect(create) {
      const disposer = create()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
  }
  return { ctx, slots, locales }
}

/** Render one component with a fresh hook cursor but persistent slot state. */
function render(component, props) {
  cursor = 0
  return component(props)
}

/** Find the first tree node matching a predicate. */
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

/** Flatten visible text from a rendered tree. */
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node !== 'object') return ''
  return textOf(node.props ? node.props.children : undefined)
}

const { ctx, slots, locales } = makeClientContext()
plugin.apply(ctx)

const main = slots.find((entry) => entry.options.name === 'main')
const sidebar = slots.find((entry) => entry.options.name === 'sidebar.panellist')
assert.ok(main !== undefined, 'the plugin registers a main page')
assert.ok(sidebar !== undefined, 'the plugin registers a left-sidebar entry')
assert.equal(main.options.key, 'ru-en-bridge')
assert.equal(sidebar.options.id, 'ru-en-bridge')
assert.equal(sidebar.options.order, 26)
assert.equal(typeof sidebar.options.label, 'function')
assert.equal(sidebar.options.label(), 'Russian-English bridge')

const sessionToggle = slots.find((entry) => entry.options.name === 'conversation.input.left')
const originalDecoration = slots.find((entry) => entry.options.name === 'conversation.chat.user.before')
const answerTail = slots.find((entry) => entry.options.name === 'conversation.chat.turnTail')
assert.ok(sessionToggle !== undefined, 'the plugin registers the per-session icon in the composer tool row')
assert.equal(sessionToggle.options.id, 'ru-en-bridge')
assert.equal(sessionToggle.options.order, 30)
assert.equal(sessionToggle.options.locale, 'ruEnBridge')
assert.ok(originalDecoration !== undefined, 'the plugin registers the original-prompt decoration')
assert.equal(typeof originalDecoration.options.select, 'function')
assert.deepEqual(
  originalDecoration.options.select({ kind: 'user', source: { kind: 'user', ruEnBridge: { original: 'Привет' } } }),
  { original: 'Привет' },
)
assert.equal(originalDecoration.options.select({ kind: 'user', source: { kind: 'user' } }), null)
assert.equal(originalDecoration.options.select({ kind: 'steering', source: { ruEnBridge: { original: 'x' } } }), null)
assert.ok(answerTail !== undefined, 'the plugin registers the answer translation in the turn tail')
assert.equal(answerTail.options.id, 'ru-en-bridge-answer')

const english = locales.find((entry) => entry.locale === 'en')
const russian = locales.find((entry) => entry.locale === 'ru')
assert.ok(english !== undefined && russian !== undefined, 'both UI dictionaries are registered')
assert.deepEqual(Object.keys(english.dictionary).sort(), Object.keys(russian.dictionary).sort(), 'dictionaries have the same keys')
assert.ok(Object.values(english.dictionary).every((value) => typeof value === 'string' && value.length > 0))
assert.ok(Object.values(russian.dictionary).every((value) => typeof value === 'string' && value.length > 0))

const mark = render(sidebar.component, { size: 20, active: true })
assert.equal(mark.type, 'svg')
assert.equal(mark.props.width, 20)
assert.equal(mark.props['aria-hidden'], 'true')

const t = (key) => english.dictionary[key] || key

// Per-session switch: off by default, one click enables exactly this session.
hookStore.length = 0
const fetches = []
globalThis.fetch = async (url, init) => {
  fetches.push({ url: String(url), init })
  const enabled = init !== undefined && typeof init.body === 'string' ? JSON.parse(init.body).enabled === true : false
  return { ok: true, status: 200, json: async () => ({ ok: true, enabled, translator: null, limits: {} }) }
}
let sessionTree = render(sessionToggle.component, { sessionId: 'session-1', t })
let sessionSwitch = find(sessionTree, (node) => node.props?.role === 'switch')
assert.ok(sessionSwitch !== undefined, 'the session switch renders with role=switch')
assert.equal(sessionSwitch.props.className, 'dsh-ru-en-icon', 'the toggle uses the compact icon-button class')
assert.equal(sessionSwitch.props['aria-checked'], false, 'the session bridge is off by default')
assert.equal(sessionSwitch.props['data-active'], 'false', 'the off switch exposes its resting visual state')
assert.equal(sessionSwitch.props['aria-label'], 'Enable or disable the Russian-English bridge for this session')
assert.equal(sessionSwitch.props.title, undefined, 'the hint is a styled tooltip, not a native title')
assert.ok(find(sessionSwitch, (node) => typeof node.type === 'function' && node.type.name === 'BridgeGlyph') !== undefined,
  'the toggle renders its outline glyph component')
let sessionTooltip = find(sessionTree, (node) => node.props?.role === 'tooltip')
assert.ok(sessionTooltip !== undefined, 'the toggle renders its tooltip next to the button')
assert.equal(sessionSwitch.props['aria-describedby'], sessionTooltip.props.id)
assert.equal(sessionTooltip.props.children, 'RU⇄EN · off. Click to turn on.')
const sessionToggleStyle = find(sessionTree, (node) => node.type === 'style')
assert.match(sessionToggleStyle.props.children, /--dsw-alias-tooltip-bg/)
assert.match(sessionToggleStyle.props.children, /--dsw-alias-interactive-bg-hover/)
assert.match(sessionToggleStyle.props.children, /--dsw-alias-state-business-primary/)
assert.match(sessionToggleStyle.props.children, /--dsw-radius-sm/)
assert.match(sessionToggleStyle.props.children, /\.dsh-ru-en-icon-wrap:hover \.dsh-ru-en-tooltip/)
sessionSwitch.props.onClick()
sessionTree = render(sessionToggle.component, { sessionId: 'session-1', t })
sessionSwitch = find(sessionTree, (node) => node.props?.role === 'switch')
assert.equal(sessionSwitch.props['aria-checked'], true, 'the click turns the session switch on')
assert.equal(sessionSwitch.props['data-active'], 'true', 'the on switch exposes its active visual state')
assert.equal(fetches.length, 1, 'the switch asks the Host for this session')
assert.match(fetches[0].url, /\/session-enable$/)
assert.deepEqual(JSON.parse(fetches[0].init.body), { sessionId: 'session-1', enabled: true })
await new Promise((resolve) => setImmediate(resolve))
sessionTree = render(sessionToggle.component, { sessionId: 'session-1', t })
assert.equal(
  find(sessionTree, (node) => node.props?.role === 'switch').props['aria-checked'],
  true,
  'the Host response keeps the switch on',
)
assert.equal(find(sessionTree, (node) => node.props?.role === 'switch').props['data-busy'], 'false')
sessionTooltip = find(sessionTree, (node) => node.props?.role === 'tooltip')
assert.equal(sessionTooltip.props.children, 'RU⇄EN · on. Click to turn off.')
delete globalThis.fetch

// The turn-tail owner passes a TurnLocation object, not a number. A historical
// Turn with a closing English reply must offer its on-demand translation then.
const fakeSnapshot = {
  order: ['assistant-1', 'turn-tail-1'],
  nodes: new Map([
    ['assistant-1', { kind: 'assistant-step', data: { status: 'settled' } }],
    ['turn-tail-1', {
      kind: 'turn-tail',
      data: {
        turn: 1,
        closing: { finalNode: { messageId: 'ans-1' }, blocks: [{ kind: 'text', text: 'Hello there.' }] },
      },
    }],
  ]),
  timeline: { turnOrder: [1, 2], turns: new Map() },
}
const useChatStub = (selector) => selector(fakeSnapshot)
hookStore.length = 0
const answerTailTree = render(answerTail.component, {
  sessionId: 'session-1', turn: { turn: 1 }, useChat: useChatStub, t,
})
assert.ok(
  find(answerTailTree, (node) => node.type === 'button' && textOf(node) === 'Translate to Russian') !== undefined,
  'a historical turn with a closing reply offers its translation',
)

hookStore.length = 0
let tree = render(main.component, { t })
assert.match(textOf(tree), /Russian-English bridge/)
assert.match(textOf(tree), /How it works/)
assert.match(textOf(tree), /Model settings/)
assert.match(textOf(tree), /Translator on/)

let toggle = find(tree, (node) => node.props?.role === 'switch')
assert.ok(toggle !== undefined, 'the page has an accessible switch')
assert.equal(toggle.props['aria-checked'], true)
assert.equal(toggle.props['aria-label'], 'Enable or disable the translator')
const textarea = find(tree, (node) => node.type === 'textarea')
assert.ok(textarea !== undefined)
assert.equal(textarea.props.disabled, false)

toggle.props.onClick()
tree = render(main.component, { t })
toggle = find(tree, (node) => node.props?.role === 'switch')
assert.equal(toggle.props['aria-checked'], false, 'clicking the switch turns the translator off')
assert.match(textOf(tree), /Translator off/)
assert.match(textOf(tree), /The translator is off/)
const disabledTextarea = find(tree, (node) => node.type === 'textarea')
assert.equal(disabledTextarea.props.disabled, true, 'the composer is disabled while the translator is off')
const sendButton = find(tree, (node) => node.type === 'button' && textOf(node) === 'Send')
assert.equal(sendButton.props.disabled, true)

toggle.props.onClick()
tree = render(main.component, { t })
assert.equal(find(tree, (node) => node.props?.role === 'switch').props['aria-checked'], true, 'the switch turns the page back on')

// A saved turn lets the initial render exercise the answer card. Revealing the
// original must add the English source under the still-visible translation.
storage.set('dsh-ru-en-bridge:v1', JSON.stringify({
  version: 1,
  settings: { enabled: true, translator: null, main: null },
  turns: [{
    id: 'turn-1',
    ruInput: 'Как дела?',
    enPrompt: 'How are you?',
    raw: 'Fine.',
    rawLanguage: 'en',
    translated: 'Хорошо.',
    translationLanguage: 'ru',
    translationError: null,
  }],
}))
hookStore.length = 0
tree = render(main.component, { t })
assert.match(textOf(tree), /How are you\?/)
assert.equal(/Fine\./.test(textOf(tree)), false, 'the original answer stays hidden until requested')
assert.match(textOf(tree), /Хорошо\./, 'the Russian translation is the visible answer body')
const originalButton = find(tree, (node) => node.type === 'button' && textOf(node) === 'Original')
assert.ok(originalButton !== undefined, 'a translated reply has an Original button')
assert.equal(originalButton.props['aria-expanded'], false)
assert.equal(typeof originalButton.props['aria-controls'], 'string')
const originalId = originalButton.props['aria-controls']
originalButton.props.onClick()
tree = render(main.component, { t })
assert.match(textOf(tree), /Хорошо\./, 'the translation stays visible when the original is revealed')
assert.equal((textOf(tree).match(/Fine\./g) || []).length, 1, 'the original is added below the translation exactly once')
const hideButton = find(tree, (node) => node.type === 'button' && textOf(node) === 'Hide original')
assert.ok(hideButton !== undefined)
assert.equal(hideButton.props['aria-expanded'], true)
assert.ok(find(tree, (node) => node.props?.id === originalId) !== undefined, 'the Original button controls the revealed block')

// A reload while an answer translation was running must not lose the raw
// answer: the saved pending marker becomes an interrupted-translation notice,
// and the English answer remains readable as the card body.
storage.set('dsh-ru-en-bridge:v1', JSON.stringify({
  version: 1,
  settings: { enabled: true, translator: null, main: null },
  turns: [{
    id: 'turn-2',
    ruInput: 'Готово?',
    enPrompt: 'Is it done?',
    raw: 'All done.',
    rawLanguage: 'en',
    translated: 'All done.',
    translationLanguage: null,
    translationError: null,
    translationPending: true,
  }],
}))
hookStore.length = 0
tree = render(main.component, { t })
assert.equal((textOf(tree).match(/All done\./g) || []).length, 1, 'an interrupted translation keeps one readable raw answer')
assert.match(textOf(tree), /Translation was stopped — the original is shown\./)
assert.match(textOf(tree), /Translation: error/)
assert.equal(find(tree, (node) => node.type === 'button' && textOf(node) === 'Original'), undefined)

const source = await readFile(new URL('./client.js', import.meta.url), 'utf8')
assert.equal(/require\(['"]@deepseek-ai\//.test(source), false, 'the client does not import Harness UI packages')
assert.equal(/document\.body\.(appendChild|append)\(/.test(source), false, 'the client does not append to document.body')
assert.match(source, /ctx\.slots\.inject\('main'/)
assert.match(source, /ctx\.slots\.inject\('sidebar\.panellist'/)
assert.match(source, /role: 'switch'/)
assert.match(source, /aria-checked/)
assert.match(source, /buildEnglishHistory/)
assert.match(source, /unexpectedLanguage/)
assert.match(source, /translationFailed/)
assert.match(source, /writeSavedState\(settings, turns\)/)

process.stdout.write('client checks passed.\n')
