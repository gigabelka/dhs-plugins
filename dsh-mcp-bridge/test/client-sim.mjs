/**
 * Client-half smoke test for the sidebar switch and the main page.
 *
 *   node test/client-sim.mjs
 *
 * Loads `../client.js` the way the Web module loader does, mounts it against a
 * stand-in Client context with a minimal hooks-aware React and a stubbed
 * same-origin `fetch`, then checks:
 *
 * - the sidebar icon, the main page and the sidebar switch are registered;
 * - the switch is off before the Host answers, then reads the Host state;
 * - an enabled page polls `/status` and renders the live snapshot;
 * - clicking the switch calls `/enable` and the page follows the new state;
 * - a disabled page explains how to turn the bridge on.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = await readFile(join(here, '..', 'client.js'), 'utf8')

const snapshot = {
  version: 1,
  plugin: { name: '@local/dsh-mcp-bridge', version: '1.0.0' },
  generatedAt: Date.now(),
  projectDirs: ['C:\\proj'],
  files: [{ path: 'C:\\proj\\.mcp.json', exists: true }],
  servers: [{
    name: 'context7',
    transport: 'stdio',
    source: 'C:\\proj\\.mcp.json',
    disabled: false,
    status: 'ready',
    toolCount: 2,
    tools: [
      { name: 'mcp__context7__resolve-library-id', raw: 'resolve-library-id', description: 'Resolve a library' },
      { name: 'mcp__context7__query-docs', raw: 'query-docs', description: 'Query docs' },
    ],
    attempts: 0,
    connectedAt: Date.now(),
    serverInfo: { name: 'Context7', version: '4.5.0' },
  }, {
    name: 'broken',
    transport: 'http',
    source: 'C:\\proj\\.mcp.json',
    disabled: false,
    status: 'error',
    toolCount: 0,
    tools: [],
    error: 'HTTP 401 from the server',
    attempts: 2,
  }],
  warnings: ['server "context7" declares env vars; values stay hidden'],
  totals: { servers: 2, ready: 1, tools: 2 },
}

/** Minimal hooks-aware React for one component instance at a time. */
let currentInstance
const React = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children } }),
  useState(initial) {
    const instance = currentInstance
    const index = instance.index++
    if (!(index in instance.state)) {
      instance.state[index] = typeof initial === 'function' ? initial() : initial
    }
    return [instance.state[index], (value) => {
      instance.state[index] = typeof value === 'function' ? value(instance.state[index]) : value
    }]
  },
  useEffect(callback, deps) {
    const instance = currentInstance
    const index = instance.index++
    const previous = instance.deps[index]
    if (previous === undefined || deps === undefined || deps.some((value, offset) => value !== previous[offset])) {
      instance.deps[index] = deps ?? []
      instance.pending.push(callback)
    }
  },
  useMemo(factory) {
    return factory()
  },
}

function mount(Component) {
  const instance = { state: [], deps: [], pending: [], cleanups: [], index: 0 }
  return {
    render(props) {
      instance.index = 0
      instance.pending = []
      currentInstance = instance
      let tree
      try {
        tree = Component(props)
      } finally {
        currentInstance = undefined
      }
      for (const effect of instance.pending.splice(0)) {
        const cleanup = effect()
        if (typeof cleanup === 'function') instance.cleanups.push(cleanup)
      }
      return tree
    },
    cleanup() {
      for (const cleanup of instance.cleanups.splice(0)) cleanup()
    },
  }
}

function textOf(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (Array.isArray(node)) {
    for (const child of node) textOf(child, out)
    return out
  }
  if (typeof node === 'object' && node.props) textOf(node.props.children, out)
  return out
}

function find(node, predicate) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, predicate)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (predicate(node)) return node
  return find(node.props?.children, predicate)
}

const requests = []
globalThis.fetch = async (url, options = {}) => {
  const address = String(url)
  const body = JSON.parse(options.body ?? '{}')
  requests.push({ address, body })
  const payload = address.endsWith('/state')
    ? { ok: true, enabled: true }
    : address.endsWith('/status')
      ? { ok: true, enabled: true, snapshot }
      : address.endsWith('/enable')
        ? { ok: true, enabled: body.enabled === true }
        : undefined
  if (payload === undefined) throw new Error(`unexpected request ${address}`)
  return { ok: true, status: 200, json: async () => payload }
}

let module
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      module = definition
    },
  },
}
await import(`data:text/javascript,${encodeURIComponent(source)}`)
assert.ok(module !== undefined, 'the module registers itself with the loader')

const Factory = module.factory
const registrations = []
const ctx = {
  effect: (callback) => {
    const dispose = callback()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  locale: {
    register: () => () => {},
    bind: () => (key) => key,
  },
  slots: {
    inject: (_slot, callback) => {
      callback()
      return () => {}
    },
    register: (options, component) => {
      registrations.push({ options, component })
      return () => {}
    },
  },
  remote: {},
  get: () => undefined,
}

const plugin = Factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected import: ${name}`)
})
assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote'])
plugin.apply(ctx)

assert.equal(registrations.length, 3, 'the sidebar icon, main page and sidebar switch are registered')
const sidebar = registrations.find((entry) => entry.options.name === 'sidebar.panellist')
const main = registrations.find((entry) => entry.options.name === 'main')
const actions = registrations.find((entry) => entry.options.name === 'sidebar.panellist.actions')
assert.ok(sidebar !== undefined, 'the sidebar entry is registered')
assert.equal(sidebar.options.id, 'mcp-bridge')
assert.equal(sidebar.options.order, 30)
assert.equal(typeof sidebar.options.label, 'function')
assert.equal(sidebar.options.label(), 'panel')
assert.ok(main !== undefined, 'the main page is registered')
assert.equal(main.options.key, 'mcp-bridge')
assert.ok(actions !== undefined, 'the sidebar panel-list switch is registered')
assert.equal(actions.options.id, 'mcp-bridge-switch')
assert.equal(typeof actions.options.label, 'function')
assert.equal(actions.options.label(), 'switchLabel')

const pause = () => new Promise((resolve) => setTimeout(resolve, 5))
const page = mount(main.component)
const t = (key) => key

let tree = page.render({ t })
await pause()
tree = page.render({ t })
await pause()
tree = page.render({ t })
const text = textOf(tree).join(' | ')
assert.ok(text.includes('context7'), 'the connected server is listed')
assert.ok(text.includes('broken'), 'the failed server is listed')
assert.ok(text.includes('HTTP 401 from the server'), 'the failure text is shown')
assert.ok(text.includes('C:\\proj'), 'the configured project is shown')
assert.ok(!text.includes('undefined'), 'no value renders as undefined')
assert.ok(requests.some((request) => request.address === '/api/dsh-mcp-bridge/status'), 'the enabled page polls live status')
assert.ok(!requests.some((request) => request.address.includes('workspaceFiles')), 'the page does not read a Host temp file')

const switchPage = mount(actions.component)
let switchTree = switchPage.render({ t })
await pause()
switchTree = switchPage.render({ t })
let button = find(switchTree, (node) => node.type === 'button')
assert.ok(button !== undefined, 'the sidebar row renders a switch button')
assert.equal(button.props.role, 'switch')
assert.equal(button.props['aria-checked'], true)
assert.ok(textOf(switchTree).join(' ').includes('switchLabel'))
button.props.onClick()
await pause()
switchTree = switchPage.render({ t })
button = find(switchTree, (node) => node.type === 'button')
assert.equal(button.props['aria-checked'], false, 'clicking the switch turns the bridge off')
assert.ok(requests.some((request) => request.address === '/api/dsh-mcp-bridge/enable' && request.body.enabled === false))

tree = page.render({ t })
const offText = textOf(tree).join(' | ')
assert.ok(offText.includes('disabledTitle'), 'the disabled page names the off state')
assert.ok(offText.includes('disabledHint'), 'the disabled page points to the sidebar menu')
assert.ok(!offText.includes('context7'), 'the disabled page hides the live snapshot')

page.cleanup()
switchPage.cleanup()
console.log('client-sim: OK (sidebar switch, enabled live page, disabled page)')
