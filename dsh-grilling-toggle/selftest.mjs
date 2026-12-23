/**
 * Host-half checks without installing the plugin or starting a real model:
 * prompt semantics, per-Session persistence, HTTP validation, route security,
 * and route/prompt registration. Run with `node selftest.mjs`.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  API_BASE,
  GRILLING_SYSTEM,
  apply,
  createRouteHandlers,
  getSessionState,
  setSessionEnabled,
} from './index.js'

let passed = 0

/** @param {string} name - check name. @param {() => void | Promise<void>} body - check body. */
async function check(name, body) {
  await body()
  passed += 1
  process.stdout.write(`ok ${passed} - ${name}\n`)
}

await check('the instruction covers decisions, rounds, facts, and the confirmation gate', () => {
  assert.match(GRILLING_SYSTEM, /design tree/i)
  assert.match(GRILLING_SYSTEM, /frontier/i)
  assert.match(GRILLING_SYSTEM, /Ask the whole frontier in one round/i)
  assert.match(GRILLING_SYSTEM, /Number each question/i)
  assert.match(GRILLING_SYSTEM, /recommended answer/i)
  assert.match(GRILLING_SYSTEM, /wait for the user/i)
  assert.match(GRILLING_SYSTEM, /Finding facts is your job, never the user/i)
  assert.match(GRILLING_SYSTEM, /Do not implement, edit files, run mutating commands/i)
  assert.match(GRILLING_SYSTEM, /explicitly confirmed/i)
  assert.match(GRILLING_SYSTEM, /❓ \*\*Q1\*\*/)
  assert.match(GRILLING_SYSTEM, /➡️/)
  assert.match(GRILLING_SYSTEM, /If the request is already unambiguous/i)
})

/**
 * A minimal in-memory stand-in for one opened storage domain.
 *
 * @returns {{table: Function, close: Function}} domain stub.
 */
function mockDomain() {
  const tables = new Map()
  return {
    table(name) {
      let store = tables.get(name)
      if (store === undefined) {
        store = new Map()
        tables.set(name, store)
      }
      return {
        get(key) { return store.get(key) },
        async put(key, value) { store.set(key, structuredClone(value)) },
        async delete(key) { return store.delete(key) },
      }
    },
    async close() {},
  }
}

/**
 * Build a context that records route, prompt, and effect registrations.
 *
 * @returns {{ctx: any, routes: any[], sections: any[], effects: any[], domain: any}} mock context.
 */
function mockContext() {
  const routes = []
  const sections = []
  const effects = []
  const domain = mockDomain()
  const ctx = {
    get(name) {
      if (name === 'storageDomain') return { open: async () => domain }
      if (name === 'webServer') {
        return {
          register(route) {
            routes.push(route)
            return () => { route.disposed = true }
          },
        }
      }
      if (name === 'systemPrompt') {
        return {
          section(section) {
            sections.push(section)
            return () => { section.disposed = true }
          },
        }
      }
      return undefined
    },
    effect(create) {
      const disposer = create()
      effects.push(disposer)
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
    logger: { warn() {} },
  }
  return { ctx, routes, sections, effects, domain }
}

await check('a new Session is off and enabling one Session does not affect another', async () => {
  const { ctx, sections } = mockContext()
  await apply(ctx)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'grilling-toggle')
  assert.equal(sections[0].order, 651)
  assert.equal(sections[0].interpolate, false)
  assert.equal(sections[0].text({ session: { id: 'session-a' } }), '')
  assert.deepEqual(await setSessionEnabled(ctx, { sessionId: 'session-a', enabled: true }), {
    sessionId: 'session-a',
    enabled: true,
  })
  assert.equal(sections[0].text({ session: { id: 'session-a' } }), GRILLING_SYSTEM)
  assert.equal(sections[0].text({ session: { id: 'session-b' } }), '', 'another Session stays off')
  assert.equal(sections[0].text({}), '', 'an assembly without a Session gets nothing')
  assert.deepEqual(await getSessionState(ctx, { sessionId: 'session-a' }), {
    sessionId: 'session-a',
    enabled: true,
  })
  await setSessionEnabled(ctx, { sessionId: 'session-a', enabled: false })
  assert.equal(sections[0].text({ session: { id: 'session-a' } }), '', 'turning it off removes the instruction')
})

await check('the stored switch survives a new plugin instance using the same domain', async () => {
  const domain = mockDomain()
  const makeCtx = () => ({
    get(name) {
      if (name === 'storageDomain') return { open: async () => domain }
      return undefined
    },
  })
  await setSessionEnabled(makeCtx(), { sessionId: 'persisted', enabled: true })
  assert.equal((await getSessionState(makeCtx(), { sessionId: 'persisted' })).enabled, true)
})

await check('apply registers two protected same-origin routes and disposes them', async () => {
  const { ctx, routes, sections, effects } = mockContext()
  await apply(ctx)
  assert.deepEqual(routes.map((route) => route.path).sort(), [
    `${API_BASE}/session-enable`,
    `${API_BASE}/session-state`,
  ])
  assert.ok(routes.every((route) => route.kind === 'exact' && route.auth === 'anonymous' && typeof route.handler === 'function'))
  for (const dispose of effects) if (typeof dispose === 'function') dispose()
  assert.ok(routes.every((route) => route.disposed === true))
  assert.equal(sections[0].disposed, true)
})

/** @param {http.Server} server - started server. @returns {number} bound port. */
function portOf(server) {
  const address = server.address()
  assert.ok(address !== null && typeof address === 'object')
  return address.port
}

const { ctx } = mockContext()
const handlers = createRouteHandlers(ctx)
const server = http.createServer((request, response) => {
  const name = String(request.url ?? '').split('/').pop()
  const handler = handlers[name]
  if (handler === undefined) {
    response.statusCode = 404
    response.end('not found')
    return
  }
  void handler(request, response)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${portOf(server)}${API_BASE}`

/**
 * @param {string} path - endpoint suffix.
 * @param {string} method - HTTP method.
 * @param {any} [body] - JSON body.
 * @param {Record<string, string>} [headers] - extra headers.
 * @returns {Promise<{status: number, json: any}>} parsed response.
 */
async function request(path, method, body, headers = {}) {
  const response = await fetch(`${base}/${path}`, {
    method,
    headers: {
      accept: 'application/json',
      'sec-fetch-site': 'same-origin',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try {
    json = await response.json()
  } catch {
    json = null
  }
  return { status: response.status, json }
}

try {
  await check('the real HTTP layer reads, enables, and disables one Session', async () => {
    const initial = await request('session-state', 'POST', { sessionId: 'http-session' })
    assert.equal(initial.status, 200)
    assert.deepEqual(initial.json, { ok: true, sessionId: 'http-session', enabled: false })
    const enabled = await request('session-enable', 'POST', { sessionId: 'http-session', enabled: true })
    assert.equal(enabled.status, 200)
    assert.deepEqual(enabled.json, { ok: true, sessionId: 'http-session', enabled: true })
    const read = await request('session-state', 'POST', { sessionId: 'http-session' })
    assert.equal(read.json.enabled, true)
    const other = await request('session-state', 'POST', { sessionId: 'other-session' })
    assert.equal(other.json.enabled, false)
    const disabled = await request('session-enable', 'POST', { sessionId: 'http-session', enabled: false })
    assert.equal(disabled.json.enabled, false)
  })

  await check('the endpoints reject invalid verbs, bodies, booleans, and Session ids', async () => {
    assert.equal((await request('session-state', 'GET')).status, 405)
    const badJson = await fetch(`${base}/session-state`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: '{not json',
    })
    assert.equal(badJson.status, 400)
    assert.equal((await request('session-state', 'POST', {})).json.code, 'BAD_SESSION')
    assert.equal((await request('session-state', 'POST', { sessionId: '   ' })).json.code, 'BAD_SESSION')
    assert.equal((await request('session-enable', 'POST', { sessionId: 'x', enabled: 'yes' })).json.code, 'BAD_REQUEST')
    assert.equal((await request('session-enable', 'POST', { sessionId: 'x' })).status, 400)
  })

  await check('the endpoints reject cross-site requests and mismatched origins', async () => {
    const crossSite = await request('session-enable', 'POST', { sessionId: 'x', enabled: true }, {
      'sec-fetch-site': 'cross-site',
    })
    assert.equal(crossSite.status, 403)
    assert.equal(crossSite.json.code, 'FORBIDDEN')
    const badOrigin = await request('session-state', 'POST', { sessionId: 'x' }, {
      origin: 'http://attacker.invalid',
    })
    assert.equal(badOrigin.status, 403)
  })
} finally {
  await new Promise((resolve) => server.close(resolve))
}

process.stdout.write(`\n${passed} host checks passed.\n`)
