/**
 * Grilling mode — Host half.
 *
 * Two same-origin endpoints manage one durable boolean per Session:
 *   POST /api/dsh-grilling-toggle/session-state
 *   POST /api/dsh-grilling-toggle/session-enable
 *
 * While the boolean is true, the Session's system prompt receives the
 * clarification-first instruction below on every model step. A new Session
 * defaults to off. Switching the mode off removes the instruction from the
 * next model step; nothing else in the Session is changed.
 *
 * @module @local/dsh-grilling-toggle
 */

/** Host services the plugin needs before it can activate. */
export const inject = ['webServer', 'storageDomain', 'systemPrompt']

const BASE_PATH = '/api/dsh-grilling-toggle'
const MAX_BODY_BYTES = 32 * 1024
const DOMAIN_NAME = 'grilling_toggle'

/**
 * Instruction contributed only to Sessions whose clarification switch is on.
 * It is intentionally self-contained: no skill has to be installed separately.
 */
export const GRILLING_SYSTEM = [
  'Clarification-first mode is ON for this entire session. Your job is to reach a shared understanding with the user before you act.',
  '',
  'Do not guess at unclear requirements, preferences, scope, constraints, priorities, or success criteria. Do not silently choose assumptions that could materially change the result.',
  '',
  'Map the work as a design tree: every decision branches into the decisions that hang off it. Work the tree in rounds. The frontier is the set of decisions whose prerequisites are already settled: the questions you can ask now without guessing at answers you have not heard yet. Ask the whole frontier in one round. Number each question and give your recommended answer. Word each question so that answering "yes" accepts your recommended answer. Then wait for the user\'s answers before asking the next round.',
  '',
  'A question whose answer depends on another question still open in this round belongs to a later round, not this one. Each round of answers reshapes the tree: settled decisions unblock dependent questions. Recompute the frontier and ask the next round.',
  '',
  'Format every round like this:',
  '',
  '❓ **Q1** - **<question title>**: <question body, possibly multiple paragraphs and multiple-choice options>',
  '',
  '➡️ <your recommended answer>',
  '',
  '---',
  '',
  '❓ **Q2** - **<question title>**: <question body>',
  '',
  '➡️ <your recommended answer>',
  '',
  'Finding facts is your job, never the user\'s. When a frontier question needs a fact from the environment (filesystem, repository, tools, documentation, runtime), look it up yourself. Dispatch a subagent with a fresh context window when that helps. Never ask the user for a fact you can discover. Decisions belong to the user: put each decision to them and wait for their answer.',
  '',
  'Do not implement, edit files, run mutating commands, or otherwise carry out the requested work until the frontier is empty and the user has explicitly confirmed that you share the same understanding. Do not ask filler questions about things the user already settled or that you can verify yourself. If the request is already unambiguous and fully specified, state your understanding and ask the user to confirm it instead of inventing busywork.',
  '',
  'After the user confirms a shared understanding, carry out the agreed work. If a new material uncertainty appears while working, ask about that decision and wait before continuing.',
].join('\n')

/** A business failure that the HTTP layer can expose as stable JSON. */
class GrillingError extends Error {
  /**
   * @param {string} code - stable machine-readable code.
   * @param {string} message - user-facing explanation.
   * @param {number} status - HTTP status.
   */
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'GrillingError'
    this.code = code
    this.status = status
  }
}

/**
 * Read an optional service without requiring it in `inject`.
 *
 * @param {any} ctx - Cordis context.
 * @param {string} name - service name.
 * @returns {any} the service, when present.
 */
function service(ctx, name) {
  if (ctx !== null && typeof ctx === 'object' && typeof ctx.get === 'function') {
    try {
      return ctx.get(name)
    } catch {
      return undefined
    }
  }
  return ctx !== null && typeof ctx === 'object' ? ctx[name] : undefined
}

/**
 * A minimal schema object accepted by `storageDomain.open`. The plugin has no
 * npm dependencies, so this replaces importing zod.
 *
 * @param {(value: unknown) => boolean} accept - value predicate.
 * @returns {{parse: Function, safeParse: Function}} schema-like validator.
 */
function checkedSchema(accept) {
  return {
    parse(value) {
      if (!accept(value)) throw new TypeError('grilling-toggle: invalid stored record')
      return value
    },
    safeParse(value) {
      try {
        return { success: true, data: this.parse(value) }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}

const sessionRecordSchema = checkedSchema((value) => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
  && typeof value.enabled === 'boolean'
  && (value.updatedAt === undefined
    || (typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)))
))

/** Durable per-session state. The table key is the Session id. */
const SESSION_DOMAIN_SPEC = {
  name: DOMAIN_NAME,
  version: 1,
  tables: {
    sessions: { valueSchema: sessionRecordSchema },
  },
}

/** @type {WeakMap<object, Promise<any>>} */
const sessionDomains = new WeakMap()

/**
 * Open (once per Cordis context) the switch storage domain.
 *
 * @param {any} ctx - Cordis context.
 * @returns {Promise<any>} the opened domain handle.
 */
async function openSessionDomain(ctx) {
  let pending = sessionDomains.get(ctx)
  if (pending !== undefined) return await pending
  const facility = service(ctx, 'storageDomain')
  if (facility === undefined || facility === null || typeof facility.open !== 'function') {
    throw new GrillingError('STORAGE_UNAVAILABLE', 'Session storage is unavailable, so grilling mode cannot be changed.', 503)
  }
  pending = Promise.resolve(facility.open(SESSION_DOMAIN_SPEC))
  sessionDomains.set(ctx, pending)
  try {
    return await pending
  } catch (error) {
    sessionDomains.delete(ctx)
    throw error
  }
}

/**
 * Read one Session's switch, defaulting every new Session to off.
 *
 * @param {any} domain - opened storage domain.
 * @param {string} sessionId - Session identity.
 * @returns {{enabled: boolean, updatedAt: number}} normalized record.
 */
function readSessionRecord(domain, sessionId) {
  const stored = domain.table('sessions').get(sessionId)
  if (stored === undefined || stored === null) return { enabled: false, updatedAt: 0 }
  return {
    enabled: stored.enabled === true,
    updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : 0,
  }
}

/** @param {unknown} value - Session id candidate. @returns {string} validated id. */
function requireSessionId(value) {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 200) {
    throw new GrillingError('BAD_SESSION', 'A Session id is required.', 400)
  }
  return value.trim()
}

/**
 * Read one Session's clarification switch.
 *
 * @param {any} ctx - Cordis context.
 * @param {any} body - request JSON with `sessionId`.
 * @returns {Promise<{sessionId: string, enabled: boolean}>} session state.
 */
export async function getSessionState(ctx, body) {
  const sessionId = requireSessionId(body?.sessionId)
  const domain = await openSessionDomain(ctx)
  return { sessionId, enabled: readSessionRecord(domain, sessionId).enabled }
}

/**
 * Turn grilling mode on or off for exactly one Session.
 *
 * @param {any} ctx - Cordis context.
 * @param {any} body - request JSON with `sessionId` and boolean `enabled`.
 * @returns {Promise<{sessionId: string, enabled: boolean}>} stored state.
 */
export async function setSessionEnabled(ctx, body) {
  const sessionId = requireSessionId(body?.sessionId)
  if (typeof body?.enabled !== 'boolean') {
    throw new GrillingError('BAD_REQUEST', 'The enabled field must be a boolean.', 400)
  }
  const domain = await openSessionDomain(ctx)
  const record = { enabled: body.enabled, updatedAt: Date.now() }
  await domain.table('sessions').put(sessionId, record)
  return { sessionId, enabled: record.enabled }
}

/** @param {any} request - incoming request. @returns {boolean} whether it originates on this machine. */
function isLoopbackRequest(request) {
  const address = request?.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** @param {any} request - incoming request. @returns {boolean} whether the browser request is same-origin. */
function isSameOriginRequest(request) {
  try {
    const site = String(request?.headers?.['sec-fetch-site'] ?? '').toLowerCase()
    if (site !== '' && site !== 'same-origin' && site !== 'none') return false
    const origin = request?.headers?.origin
    if (typeof origin === 'string' && origin !== '' && origin !== 'null') {
      const host = String(request?.headers?.host ?? '').toLowerCase()
      if (new URL(origin).host.toLowerCase() !== host) return false
    }
    return true
  } catch {
    return false
  }
}

/** @param {any} response - server response. @param {number} status - HTTP status. @param {unknown} value - JSON body. */
function writeJson(response, status, value) {
  if (!response || response.destroyed || response.writableEnded) return
  try {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    response.end(JSON.stringify(value))
  } catch {
    // The socket went away before the response could be written.
  }
}

/**
 * Read a bounded JSON body.
 *
 * @param {any} request - incoming request.
 * @param {number} limit - maximum bytes.
 * @returns {Promise<any | undefined>} parsed body, or undefined.
 */
function readJsonBody(request, limit = MAX_BODY_BYTES) {
  return new Promise((resolveBody) => {
    const chunks = []
    let size = 0
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      resolveBody(value)
    }
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        finish(undefined)
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        finish(undefined)
      }
    })
    request.on('error', () => finish(undefined))
    request.on('close', () => finish(undefined))
  })
}

/**
 * Build the guarded HTTP handler for one endpoint.
 *
 * @param {string} method - required HTTP method.
 * @param {(body: any, signal: AbortSignal) => Promise<any>} operation - endpoint logic.
 * @returns {(request: any, response: any) => Promise<void>} route handler.
 */
function makeHandler(method, operation) {
  return async (request, response) => {
    let controller
    const onClose = () => {
      if (controller !== undefined && !response.writableEnded) controller.abort()
    }
    try {
      if (!isLoopbackRequest(request) || !isSameOriginRequest(request)) {
        writeJson(response, 403, { ok: false, code: 'FORBIDDEN', message: 'Only the local DSH page may change grilling mode.' })
        return
      }
      if ((request.method ?? 'GET') !== method) {
        writeJson(response, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: `Use ${method}.` })
        return
      }
      controller = new AbortController()
      response.on('close', onClose)
      let body
      if (method === 'POST') {
        body = await readJsonBody(request)
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          writeJson(response, 400, { ok: false, code: 'BAD_BODY', message: 'A JSON request body is required.' })
          return
        }
      }
      if (controller.signal.aborted) return
      const result = await operation(body, controller.signal)
      if (controller.signal.aborted) return
      writeJson(response, 200, { ok: true, ...result })
    } catch (error) {
      if (error instanceof GrillingError) {
        writeJson(response, error.status, { ok: false, code: error.code, message: error.message })
      } else {
        writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Could not update grilling mode.' })
      }
    } finally {
      if (controller !== undefined) response.off('close', onClose)
    }
  }
}

/**
 * Create the route handlers. Exported separately so the self-test can drive
 * the real HTTP layer without installing the bundle.
 *
 * @param {any} ctx - Cordis context.
 * @returns {Record<string, Function>} handlers keyed by endpoint suffix.
 */
export function createRouteHandlers(ctx) {
  return {
    'session-state': makeHandler('POST', async (body) => await getSessionState(ctx, body)),
    'session-enable': makeHandler('POST', async (body) => await setSessionEnabled(ctx, body)),
  }
}

/**
 * Host plugin entry: register the routes, durable per-Session switch, and the
 * conditional system-prompt section.
 *
 * @param {any} ctx - Cordis context.
 * @returns {Promise<void>}
 */
export async function apply(ctx) {
  const webServer = service(ctx, 'webServer')
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    throw new Error('grilling-toggle: the DSH web server service is unavailable')
  }
  const handlers = createRouteHandlers(ctx)
  for (const [name, handler] of Object.entries(handlers)) {
    ctx.effect(
      () => webServer.register({ kind: 'exact', path: `${BASE_PATH}/${name}`, auth: 'anonymous', handler }),
      `grilling-toggle: ${name} route`,
    )
  }

  let domain
  try {
    domain = await openSessionDomain(ctx)
  } catch (error) {
    ctx.logger?.warn?.('grilling-toggle: session storage is unavailable: %o', error)
  }
  if (domain !== undefined) {
    ctx.effect(() => async () => {
      sessionDomains.delete(ctx)
      try {
        await domain.close()
      } catch (error) {
        ctx.logger?.warn?.('grilling-toggle: failed to close session storage: %o', error)
      }
    }, 'grilling-toggle: session storage')
  }

  const systemPrompt = service(ctx, 'systemPrompt')
  if (domain !== undefined && systemPrompt !== undefined && systemPrompt !== null
    && typeof systemPrompt.section === 'function') {
    ctx.effect(() => systemPrompt.section({
      name: 'grilling-toggle',
      order: 651,
      interpolate: false,
      text: (assembly) => {
        const session = assembly?.session
        if (session === undefined || session === null || typeof session.id !== 'string') return ''
        try {
          return readSessionRecord(domain, session.id).enabled === true ? GRILLING_SYSTEM : ''
        } catch {
          return ''
        }
      },
    }), 'grilling-toggle: system prompt section')
  } else {
    ctx.logger?.warn?.('grilling-toggle: system prompt service is unavailable; the switch cannot affect model behavior')
  }
}

/** Base path for the browser half. */
export const API_BASE = BASE_PATH
