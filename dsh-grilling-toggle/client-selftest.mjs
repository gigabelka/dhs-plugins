/**
 * Browser-half checks without a browser: a tiny module-loader and hook
 * stand-in loads the real client.js, registers its slot entries, renders the
 * switch, and drives it against a mock Host. Run with `node client-selftest.mjs`.
 */
import assert from 'node:assert/strict'

const modules = new Map()
globalThis.window = {
  __ModuleLoader__: {
    load(spec) {
      modules.set(spec.id, spec)
    },
  },
}

let hookStore = []
let cursor = 0
let pendingEffects = []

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
  useEffect(effect, deps) {
    const index = cursor
    cursor += 1
    const previous = hookStore[index]
    const changed = previous === undefined
      || !Array.isArray(deps)
      || previous.deps.length !== deps.length
      || deps.some((value, position) => !Object.is(value, previous.deps[position]))
    if (changed) {
      pendingEffects.push(() => {
        if (previous !== undefined && typeof previous.cleanup === 'function') previous.cleanup()
        hookStore[index] = { deps, cleanup: effect() }
      })
    }
  },
}

await import('./client.js')
const spec = modules.get('@local/dsh-grilling-toggle')
assert.ok(spec !== undefined, 'the client module registers itself under the package name')

const plugin = spec.factory((id) => {
  if (id === 'react') return React
  throw new Error(`unexpected module ${id}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale'])

/** A Client context stub that records slot and locale registrations. */
function makeClientContext(boundLocale = 'en') {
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
        return (key) => locales.find((entry) => entry.locale === boundLocale)?.dictionary[key] || key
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

/** Render one component, then run effects whose dependencies changed. */
function render(component, props) {
  cursor = 0
  pendingEffects = []
  const tree = component(props)
  const effects = pendingEffects
  pendingEffects = []
  for (const effect of effects) effect()
  return tree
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

/** Let pending fetch chains settle, then redraw the component. */
async function settle(component, props) {
  await new Promise((resolve) => setImmediate(resolve))
  return render(component, props)
}

const { ctx, slots, locales } = makeClientContext('en')
plugin.apply(ctx)

assert.equal(slots.length, 1, 'the plugin registers exactly one slot entry')
const toggle = slots[0]
assert.equal(toggle.options.name, 'conversation.input.left')
assert.equal(toggle.options.id, 'grilling-toggle')
assert.equal(toggle.options.order, 31, 'the icon sits immediately after the RU⇄EN bridge entry')
assert.equal(toggle.options.locale, 'grillingToggle')
assert.equal(toggle.options.label(), 'grilling')

const english = locales.find((entry) => entry.locale === 'en')
const russian = locales.find((entry) => entry.locale === 'ru')
assert.ok(english !== undefined && russian !== undefined, 'both UI dictionaries are registered')
assert.deepEqual(Object.keys(english.dictionary).sort(), Object.keys(russian.dictionary).sort(), 'dictionaries have the same keys')
assert.ok(Object.values(english.dictionary).every((value) => typeof value === 'string' && value.length > 0))
assert.ok(Object.values(russian.dictionary).every((value) => typeof value === 'string' && value.length > 0))
assert.equal(russian.dictionary.toggleShort, 'grilling')

const t = (key) => english.dictionary[key] || key

// Per-session switch: the initial host read is off, a click enables only this
// Session, and the next Session starts off.
const hostState = new Map()
const fetches = []
const failNext = new Set()
globalThis.fetch = async (url, init) => {
  fetches.push({ url: String(url), init })
  const body = init !== undefined && typeof init.body === 'string' ? JSON.parse(init.body) : {}
  const operation = String(url).endsWith('/session-enable') ? 'enable' : 'state'
  const failureKey = `${operation}:${body.sessionId}`
  if (failNext.has(failureKey)) {
    failNext.delete(failureKey)
    throw new TypeError('simulated network failure')
  }
  if (operation === 'enable') hostState.set(body.sessionId, body.enabled === true)
  return {
    ok: true,
    status: 200,
    json: async () => ({ ok: true, sessionId: body.sessionId, enabled: hostState.get(body.sessionId) === true }),
  }
}

hookStore = []
let tree = render(toggle.component, { sessionId: 'session-1', t })
tree = await settle(toggle.component, { sessionId: 'session-1', t })
let control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.ok(control !== undefined, 'the Session toggle renders with role=switch')
assert.equal(control.props.className, 'dsh-grilling-icon', 'the toggle uses the compact icon-button class')
assert.equal(control.props.role, 'switch')
assert.equal(control.props['aria-checked'], false, 'the switch is off by default')
assert.equal(control.props['data-active'], 'false', 'the off switch exposes its resting visual state')
assert.equal(control.props['data-busy'], 'false')
assert.equal(control.props['data-grilling-toggle'], 'session-1')
assert.equal(control.props['aria-label'], 'Enable or disable grilling mode for this session')
assert.equal(control.props.title, undefined, 'the hint is a styled tooltip, not a native title')
assert.ok(find(control, (node) => typeof node.type === 'function' && node.type.name === 'GrillingGlyph') !== undefined,
  'the toggle renders its outline glyph component')
let tooltip = find(tree, (node) => node.props?.role === 'tooltip')
assert.ok(tooltip !== undefined, 'the toggle renders its tooltip next to the button')
assert.equal(control.props['aria-describedby'], tooltip.props.id)
assert.equal(tooltip.props.children, 'grilling · off. Click to turn on.')
const toggleStyle = find(tree, (node) => node.type === 'style')
assert.match(toggleStyle.props.children, /--dsw-alias-tooltip-bg/)
assert.match(toggleStyle.props.children, /--dsw-alias-interactive-bg-hover/)
assert.match(toggleStyle.props.children, /--dsw-alias-state-business-primary/)
assert.match(toggleStyle.props.children, /--dsw-radius-sm/)
assert.match(toggleStyle.props.children, /\.dsh-grilling-icon-wrap:hover \.dsh-grilling-tooltip/)
assert.equal(find(tree, (node) => node.props?.role === 'status')?.props.children,
  'Grilling mode is off for this session. Click to instruct the model to ask one question at a time through answer selectors until the task is clear.')

control.props.onClick()
tree = await settle(toggle.component, { sessionId: 'session-1', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props['aria-checked'], true, 'the click turns the Session switch on')
assert.equal(control.props['data-active'], 'true', 'the on switch exposes its active visual state')
tooltip = find(tree, (node) => node.props?.role === 'tooltip')
assert.equal(tooltip.props.children, 'grilling · on. Click to turn off.')
assert.match(find(tree, (node) => node.props?.role === 'status').props.children, /instructed to ask/i)
assert.match(find(tree, (node) => node.props?.role === 'status').props.children, /answer selectors/i)
assert.match(find(tree, (node) => node.props?.role === 'status').props.children, /wait for each answer/i)
assert.ok(fetches.some((entry) => entry.url.endsWith('/session-enable')
  && JSON.parse(entry.init.body).sessionId === 'session-1'
  && JSON.parse(entry.init.body).enabled === true), 'the switch asks the Host for this Session only')

// A different Session has a separate hook store and its own Host default.
hookStore = []
tree = render(toggle.component, { sessionId: 'session-2', t })
tree = await settle(toggle.component, { sessionId: 'session-2', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props['aria-checked'], false, 'another Session starts off')

// Turning the first Session off is stored in the same per-Session location.
hookStore = []
tree = render(toggle.component, { sessionId: 'session-1', t })
tree = await settle(toggle.component, { sessionId: 'session-1', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props['aria-checked'], true, 'reopening the Session restores its saved switch')
control.props.onClick()
tree = await settle(toggle.component, { sessionId: 'session-1', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props['aria-checked'], false, 'the second click turns it off')

// A failed initial read must not masquerade as a confirmed off switch. It
// becomes a focusable Retry button, and retrying returns to the switch.
 failNext.add('state:read-fail')
hookStore = []
tree = render(toggle.component, { sessionId: 'read-fail', t })
tree = await settle(toggle.component, { sessionId: 'read-fail', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props.role, 'button', 'an unknown state is not exposed as an off switch')
assert.equal(control.props['aria-checked'], undefined)
assert.equal(control.props['data-grilling-status'], 'error')
assert.equal(control.props.disabled, undefined, 'the retry control stays focusable')
assert.equal(control.props['aria-label'], 'Could not read or save grilling mode. Click to retry.')
assert.ok(find(tree, (node) => node.props?.role === 'status')?.props.children.includes('Could not read or save'))
control.props.onClick()
tree = await settle(toggle.component, { sessionId: 'read-fail', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props.role, 'switch')
assert.equal(control.props['aria-checked'], false, 'the successful retry shows the Host state')

// A failed write shows Retry instead of silently looking like an ordinary
// ready switch; retrying the same desired state succeeds.
failNext.add('enable:write-fail')
hookStore = []
tree = render(toggle.component, { sessionId: 'write-fail', t })
tree = await settle(toggle.component, { sessionId: 'write-fail', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props.role, 'switch')
control.props.onClick()
tree = await settle(toggle.component, { sessionId: 'write-fail', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props.role, 'button', 'a failed save is shown as an error, not a ready switch')
assert.equal(control.props['data-grilling-status'], 'error')
assert.equal(find(tree, (node) => node.props?.role === 'tooltip').props.children,
  'grilling · error. Click to retry.')
control.props.onClick()
tree = await settle(toggle.component, { sessionId: 'write-fail', t })
control = find(tree, (node) => node.type === 'button' && 'data-grilling-toggle' in (node.props ?? {}))
assert.equal(control.props.role, 'switch')
assert.equal(control.props['aria-checked'], true, 'retrying the failed write applies the requested state')

// The no-Session composer renders nothing.
hookStore = []
assert.equal(render(toggle.component, { sessionId: undefined, t }), null)

delete globalThis.fetch
process.stdout.write('Client checks passed.\n')
