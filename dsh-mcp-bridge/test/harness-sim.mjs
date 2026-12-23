/**
 * Host-glue smoke test with a stand-in Cordis context.
 *
 *   node test/harness-sim.mjs
 *
 * Mounts the real `apply()` from `../index.js` against a fake context and a
 * shared in-memory storage domain, points it at a throwaway project whose
 * `.mcp.json` declares a Streamable HTTP server served by this script, and
 * checks end to end that:
 *
 * - the bridge is off by default and publishes no tools while off;
 * - enabling it through the same HTTP routes the sidebar switch uses connects
 *   the server and publishes `mcp__<server>__<tool>`;
 * - the status endpoint and the index injection reflect the live snapshot;
 * - the switch survives a plugin reload (off -> on -> reload -> still on);
 * - disabling removes the tools and closes the server;
 * - disposing the plugin leaves no tools or listeners behind.
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { apply } from '../index.js'

const BASE = '/api/dsh-mcp-bridge'
const server = createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const message = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (message.id === undefined) {
    response.statusCode = 202
    response.end()
    return
  }
  response.setHeader('content-type', 'application/json')
  const result = message.method === 'initialize'
    ? { protocolVersion: '2025-06-18', serverInfo: { name: 'fixture', version: '1.0.0' }, capabilities: { tools: {} } }
    : message.method === 'tools/list'
      ? {
        tools: [{
          name: 'ping',
          description: 'Answer with pong.',
          inputSchema: { type: 'object', properties: { note: { type: 'string' } } },
        }],
      }
      : { content: [{ type: 'text', text: 'pong' }] }
  response.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const project = await mkdtemp(join(tmpdir(), 'mcp-bridge-harness-'))
await writeFile(join(project, '.mcp.json'), JSON.stringify({
  mcpServers: {
    fixture: { type: 'http', url: `http://127.0.0.1:${port}/mcp` },
  },
}))

/** Records shared by every storage-domain instance, like the real profile disk. */
const stored = new Map()
const storageFacility = {
  async open(spec) {
    if (!stored.has(spec.name)) stored.set(spec.name, new Map())
    const tables = stored.get(spec.name)
    return {
      name: spec.name,
      table(name) {
        if (!tables.has(name)) tables.set(name, new Map())
        const map = tables.get(name)
        return {
          get(key) { return map.get(key) },
          async put(key, value) { map.set(key, value) },
          async delete(key) { return map.delete(key) },
        }
      },
      async close() {},
    }
  },
}

function makeEnv() {
  const tools = new Map()
  const routes = new Map()
  const listeners = new Map()
  const disposers = []
  const webServer = {
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  }
  const ctx = {
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    get(name) {
      if (name === 'tools') return ctx.tools
      if (name === 'workingDirectory') return { defaultDirectory: project }
      if (name === 'webServer') return webServer
      if (name === 'storageDomain') return storageFacility
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    on(name, listener) {
      const list = listeners.get(name) ?? []
      list.push(listener)
      listeners.set(name, list)
      return () => {
        const current = listeners.get(name) ?? []
        listeners.set(name, current.filter((entry) => entry !== listener))
      }
    },
  }
  return {
    ctx,
    tools,
    routes,
    listeners,
    async close() {
      for (const dispose of disposers.splice(0).reverse()) await dispose()
    },
  }
}

async function call(env, name, body) {
  const route = env.routes.get(`${BASE}/${name}`)
  assert.ok(route !== undefined, `route ${name} is registered`)
  const request = Readable.from([Buffer.from(JSON.stringify(body))])
  request.method = 'POST'
  request.socket = { remoteAddress: '127.0.0.1' }
  request.headers = { host: '127.0.0.1:1', 'content-type': 'application/json' }
  const chunks = []
  let status = 0
  const response = new EventEmitter()
  response.writableEnded = false
  response.destroyed = false
  response.writeHead = (code) => { status = code }
  response.end = (text) => { chunks.push(text); response.writableEnded = true }
  await route.handler(request, response)
  return { status, body: JSON.parse(chunks.join('') || '{}') }
}

async function waitFor(predicate, message, timeout = 15000) {
  const deadline = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail(message)
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
}

const options = { projects: [project], watch: false, reconnect: false }
let env = makeEnv()
try {
  await apply(env.ctx, options)
  const initial = await call(env, 'state', {})
  assert.equal(initial.body.ok, true)
  assert.equal(initial.body.enabled, false, 'a fresh bridge is off by default')
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(env.tools.size, 0, 'the disabled bridge publishes no tools')
  assert.equal((await call(env, 'status', {})).body.enabled, false)

  const enabled = await call(env, 'enable', { enabled: true })
  assert.equal(enabled.status, 200)
  assert.equal(enabled.body.enabled, true)
  await waitFor(() => env.tools.size === 1, 'one tool reaches the registry after enabling')

  const definition = env.tools.get('mcp__fixture__ping')
  assert.ok(definition !== undefined, `unexpected tool names: ${[...env.tools.keys()].join(', ')}`)
  assert.equal(definition.parameters.type, 'object')
  assert.ok(definition.parameters.properties.note !== undefined)
  const value = await definition.execute({ note: 'hello' }, { signal: new AbortController().signal })
  assert.equal(value, 'pong', 'the registered tool calls the server')

  const status = await call(env, 'status', {})
  assert.equal(status.body.enabled, true)
  assert.equal(status.body.snapshot.servers[0].name, 'fixture')
  assert.equal(status.body.snapshot.servers[0].status, 'ready')
  assert.equal(status.body.snapshot.totals.tools, 1)

  const table = []
  for (const listener of env.listeners.get('webserver/index-inject') ?? []) listener(table, {})
  assert.equal(table.length, 1, 'one index injection row')
  assert.equal(table[0].kind, 'script')
  const match = /^window\.__DSH_MCP_BRIDGE__=(.*);$/s.exec(table[0].text)
  assert.ok(match !== null, 'the injected script assigns the bridge global')
  const payload = JSON.parse(match[1])
  assert.equal(payload.snapshot.servers[0].name, 'fixture')

  const statusDeadline = Date.now() + 5000
  let fileStatus
  for (;;) {
    try {
      fileStatus = JSON.parse(await readFile(payload.statusFile, 'utf8'))
      break
    } catch (error) {
      if (Date.now() > statusDeadline) throw error
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
  }
  assert.equal(fileStatus.totals.ready, 1)

  // A plugin reload (new context, same storage) must remember the switch.
  await env.close()
  await waitFor(() => env.tools.size === 0, 'disposing the plugin unregisters its tools')
  env = makeEnv()
  await apply(env.ctx, options)
  assert.equal((await call(env, 'state', {})).body.enabled, true, 'the switch survives a reload')
  await waitFor(() => env.tools.size === 1, 'the enabled bridge resumes after reload')

  const disabled = await call(env, 'enable', { enabled: false })
  assert.equal(disabled.body.enabled, false)
  await waitFor(() => env.tools.size === 0, 'disabling removes the published tools')
  const afterOff = await call(env, 'status', {})
  assert.equal(afterOff.body.enabled, false)
  assert.equal(afterOff.body.snapshot, undefined)

  console.log('harness-sim: OK (default off, toggle routes, live status, persistence)')
} finally {
  await env.close()
  await new Promise((resolve) => server.close(resolve))
  await rm(project, { recursive: true, force: true })
}
