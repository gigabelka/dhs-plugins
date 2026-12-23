/**
 * Host switch smoke test with a stand-in Cordis context.
 *
 *   node test/switch-sim.mjs
 *
 * Checks that the Claude Bridge is off by default, that enabling it through
 * the same HTTP routes the sidebar switch uses registers the skill provider
 * and publishes the project's `.claude` entries, that disabling removes the
 * provider again, and that the global switch survives a plugin reload.
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { apply } from '../index.js'

const BASE = '/api/dsh-claude-bridge'
const project = await mkdtemp(join(tmpdir(), 'claude-bridge-switch-'))
await mkdir(join(project, '.claude', 'skills', 'demo-skill'), { recursive: true })
await mkdir(join(project, '.claude', 'agents'), { recursive: true })
await writeFile(join(project, '.claude', 'skills', 'demo-skill', 'SKILL.md'), [
  '---',
  'name: demo-skill',
  'description: A fixture skill used by the switch self-test.',
  '---',
  '',
  'Do the demo thing.',
  '',
].join('\n'))
await writeFile(join(project, '.claude', 'agents', 'reviewer.md'), [
  '---',
  'name: reviewer',
  'description: A fixture agent used by the switch self-test.',
  '---',
  '',
  'Review the change.',
  '',
].join('\n'))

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
  const routes = new Map()
  const disposers = []
  let provider
  let providerAborted = false
  const webServer = {
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  }
  const ctx = {
    skills: {
      registerProvider(create) {
        const lifecycle = new AbortController()
        provider = create({
          signal: lifecycle.signal,
          invalidate() {},
        })
        providerAborted = false
        return () => {
          lifecycle.abort()
          provider = undefined
          providerAborted = true
        }
      },
    },
    get(name) {
      if (name === 'webServer') return webServer
      if (name === 'storageDomain') return storageFacility
      if (name === 'skills') return ctx.skills
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
  return {
    ctx,
    routes,
    get provider() { return provider },
    get providerAborted() { return providerAborted },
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

let env = makeEnv()
try {
  await apply(env.ctx, { userLevel: false, watch: false })
  assert.equal((await call(env, 'state', {})).body.enabled, false, 'a fresh bridge is off by default')
  assert.equal(env.provider, undefined, 'the disabled bridge registers no provider')

  const enabled = await call(env, 'enable', { enabled: true })
  assert.equal(enabled.status, 200)
  assert.equal(enabled.body.enabled, true)
  assert.ok(env.provider !== undefined, 'enabling registers the provider')
  const candidates = await env.provider.list({ cwd: project })
  const names = candidates.map((candidate) => candidate.name)
  assert.ok(names.includes('demo-skill'), `skill missing, got: ${names.join(', ')}`)
  assert.ok(names.includes('agent-reviewer'), `agent missing, got: ${names.join(', ')}`)

  const disabled = await call(env, 'enable', { enabled: false })
  assert.equal(disabled.body.enabled, false)
  assert.equal(env.provider, undefined, 'disabling unregisters the provider')
  assert.equal(env.providerAborted, true, 'the provider lifecycle is aborted on disable')

  // A plugin reload (new context, same storage) must remember the switch.
  await call(env, 'enable', { enabled: true })
  await env.close()
  env = makeEnv()
  await apply(env.ctx, { userLevel: false, watch: false })
  assert.equal((await call(env, 'state', {})).body.enabled, true, 'the switch survives a reload')
  assert.ok(env.provider !== undefined, 'the enabled bridge registers its provider after reload')
  await call(env, 'enable', { enabled: false })
  assert.equal(env.provider, undefined)

  console.log('switch-sim: OK (default off, provider on/off, persistence)')
} finally {
  await env.close()
  await rm(project, { recursive: true, force: true })
}
