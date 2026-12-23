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
  validateGrillingQuestion,
} from './index.js'

let passed = 0

/** @param {string} name - check name. @param {() => void | Promise<void>} body - check body. */
async function check(name, body) {
  await body()
  passed += 1
  process.stdout.write(`ok ${passed} - ${name}\n`)
}

await check('the instruction uses one native question at a time with selectable answers', () => {
  assert.match(GRILLING_SYSTEM, /design tree/i)
  assert.match(GRILLING_SYSTEM, /frontier/i)
  assert.match(GRILLING_SYSTEM, /native `ask_user_question` tool/i)
  assert.match(GRILLING_SYSTEM, /never as numbered questions or option lists in chat text/i)
  assert.match(GRILLING_SYSTEM, /exactly one item in `questions`/i)
  assert.match(GRILLING_SYSTEM, /Do not batch several questions/i)
  assert.match(GRILLING_SYSTEM, /at least two distinct choices/i)
  assert.match(GRILLING_SYSTEM, /recommended answer first/i)
  assert.match(GRILLING_SYSTEM, /" \(Recommended\)"/)
  assert.match(GRILLING_SYSTEM, /multi_select: true/i)
  assert.match(GRILLING_SYSTEM, /waits for the user/i)
  assert.match(GRILLING_SYSTEM, /only then ask the next unresolved frontier question/i)
  assert.match(GRILLING_SYSTEM, /skipped the question/i)
  assert.match(GRILLING_SYSTEM, /pending or timed-out call is not an answer/i)
  assert.match(GRILLING_SYSTEM, /Finding facts is your job, never the user/i)
  assert.match(GRILLING_SYSTEM, /Do not implement, edit files, run mutating commands/i)
  assert.match(GRILLING_SYSTEM, /explicitly confirmed/i)
  assert.doesNotMatch(GRILLING_SYSTEM, /\*\*Q1\*\*/, 'the old text questionnaire format is gone')
  assert.match(GRILLING_SYSTEM, /If the request is already unambiguous/i)
  assert.match(GRILLING_SYSTEM, /confirm it through ask_user_question/i)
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
 * @returns {{ctx: any, routes: any[], sections: any[], effects: any[], guards: any[], domain: any}} mock context.
 */
function mockContext() {
  const routes = []
  const sections = []
  const effects = []
  const guards = []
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
      if (name === 'tools') {
        return {
          guard(guard) {
            guards.push(guard)
            return () => { guard.disposed = true }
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
  return { ctx, routes, sections, effects, guards, domain }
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

await check('the guard checks native calls only while the Session switch is on', async () => {
  const { ctx, guards } = mockContext()
  await apply(ctx)
  assert.equal(guards.length, 1, 'apply registers one tool guard')
  const guard = guards[0]
  const call = (sessionId, args, name = 'ask_user_question') => ({
    name,
    agent: { id: sessionId },
    arguments: args,
  })
  const valid = {
    questions: [{
      id: 'login-api',
      header: 'Login API',
      question: 'Which API should the login form use?',
      options: [
        { label: 'DataViz (Recommended)', description: 'Keeps the current primary API.' },
        { label: 'ASC', description: 'Uses the second configured API.' },
      ],
    }],
  }
  assert.equal(guard(call('guarded', valid)), undefined, 'a Session with the switch off is untouched')
  assert.equal(guard(call('guarded', valid, 'another_tool')), undefined, 'other tools are untouched')
  assert.equal(validateGrillingQuestion({ questions: 'invalid' }), undefined, 'malformed arguments stay with the tool schema')

  await setSessionEnabled(ctx, { sessionId: 'guarded', enabled: true })
  assert.equal(guard(call('guarded', valid)), undefined, 'one question with two distinct options is allowed')
  assert.equal(guard(call('guarded', valid, 'another_tool')), undefined, 'other tools remain untouched')
  assert.match(guard(call('guarded', {
    questions: [valid.questions[0], { ...valid.questions[0], id: 'second' }],
  })), /one at a time/i, 'a batch is denied')
  assert.match(guard(call('guarded', { questions: [] })), /one at a time/i, 'an empty batch is denied')
  assert.match(guard(call('guarded', {
    questions: [{ ...valid.questions[0], options: undefined }],
  })), /answer selector/i, 'a question without options is denied')
  assert.match(guard(call('guarded', {
    questions: [{ ...valid.questions[0], options: [{ label: 'Only option' }] }],
  })), /at least two distinct/i, 'a single option is denied')
  assert.match(guard(call('guarded', {
    questions: [{ ...valid.questions[0], options: [{ label: 'Same' }, { label: ' Same ' }] }],
  })), /at least two distinct/i, 'duplicate options are denied')
  assert.equal(guard(call('other', valid)), undefined, 'another Session stays untouched')

  await setSessionEnabled(ctx, { sessionId: 'guarded', enabled: false })
  assert.equal(guard(call('guarded', { questions: [] })), undefined, 'switching off removes the guard')
})

await check('apply registers two protected same-origin routes, a guard, and disposes them', async () => {
  const { ctx, routes, sections, effects, guards } = mockContext()
  await apply(ctx)
  assert.deepEqual(routes.map((route) => route.path).sort(), [
    `${API_BASE}/session-enable`,
    `${API_BASE}/session-state`,
  ])
  assert.ok(routes.every((route) => route.kind === 'exact' && route.auth === 'anonymous' && typeof route.handler === 'function'))
  for (const dispose of effects) if (typeof dispose === 'function') dispose()
  assert.ok(routes.every((route) => route.disposed === true))
  assert.equal(sections[0].disposed, true)
  assert.equal(guards[0].disposed, true)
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
