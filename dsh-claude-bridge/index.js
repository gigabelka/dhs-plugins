/**
 * Claude Project Bridge — host half.
 *
 * Discovers the Claude Code project configuration that DSH does not read by
 * itself and publishes it to the session skill catalog:
 *
 * - `<dir>/.claude/skills/<name>/SKILL.md` (and flat `<name>.md`) become skills;
 * - `<dir>/.claude/agents/<name>.md` become skills named `agent-<name>`, so the
 *   model can load one and follow that delegated-agent prompt in the session.
 *
 * Directories are collected from the working directory up to the filesystem
 * root, nearest first, plus `~/.claude` as the lowest-priority user layer.
 * CLAUDE.md itself is not injected here: DSH's `dsh-agent-instructions` row
 * already renders `AGENTS.md`/`CLAUDE.md` as workspace instructions, and a
 * second copy would only duplicate prompt tokens. The sidebar panel reports
 * that file instead.
 *
 * @module @local/dsh-claude-bridge
 */
import { watch as watchDirectory } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

/** Services this host half cannot work without. */
export const inject = ['skills', 'webServer', 'storageDomain']

/** Base path of the same-origin switch endpoints. */
const API_BASE = '/api/dsh-claude-bridge'
/** Durable storage domain for the global bridge switch. */
const SWITCH_DOMAIN = 'claude_bridge_switch'
/** Table and key that hold the single global switch record. */
const SWITCH_TABLE = 'settings'
const SWITCH_KEY = 'state'
/** Bound for one HTTP JSON body. */
const MAX_BODY_BYTES = 32 * 1024

/** Provider name recorded on every skill this host half publishes. */
const PROVIDER = 'claude-project'
/** Claude's own source labels, reused for skill summaries. */
const SOURCE = 'project-claude'
/** Skill names must be kebab-case to pass the skill registry validation. */
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** Description cap keeps one accidental wall of prose out of the model catalog. */
const MAX_DESCRIPTION = 320

/**
 * Resolve the row config into a complete option set. The bundle declares no
 * Config schema, so every field is optional and unknown fields are ignored.
 *
 * @param {unknown} config - the Loader row config.
 * @returns {{skills: boolean, agents: boolean, agentPrefix: string, maxEntries: number, watch: boolean}}
 */
function normalizeOptions(config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const prefix = typeof raw.agentPrefix === 'string' && raw.agentPrefix.trim().length > 0
    ? raw.agentPrefix.trim()
    : 'agent-'
  const maxEntries = Number.isInteger(raw.maxEntries) && raw.maxEntries > 0
    ? Math.min(raw.maxEntries, 500)
    : 80
  return {
    skills: raw.skills !== false,
    agents: raw.agents !== false,
    agentPrefix: prefix.endsWith('-') ? prefix : `${prefix}-`,
    maxEntries,
    userLevel: raw.userLevel !== false,
    watch: raw.watch !== false,
  }
}

/**
 * Lower-case one candidate name and reduce it to kebab case.
 *
 * @param {unknown} value - raw name from frontmatter or a file name.
 * @returns {string} a kebab-case name, possibly empty.
 */
function normalizeName(value) {
  if (typeof value !== 'string') return ''
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

/**
 * Read a YAML frontmatter block with the small subset Claude files use: flat
 * `key: value` pairs with optional quotes. Lists and nested maps are skipped;
 * the body is returned untouched.
 *
 * @param {string} text - complete file text.
 * @returns {{data: Record<string, string | boolean>, body: string}} parsed frontmatter and the body after it.
 */
function parseFrontmatter(text) {
  const source = text.replace(/^\uFEFF/, '')
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
  if (match === null) return { data: {}, body: source }
  const data = {}
  for (const line of match[1].split(/\r?\n/)) {
    if (line.length === 0 || /^[ \t]/.test(line) || line.trimStart().startsWith('#')) continue
    const separator = line.indexOf(':')
    if (separator <= 0) continue
    const key = line.slice(0, separator).trim()
    if (key.length === 0) continue
    let value = line.slice(separator + 1).trim()
    if (value.length === 0) continue
    if ((value.startsWith('"') && value.endsWith('"') && value.length > 1)
      || (value.startsWith("'") && value.endsWith("'") && value.length > 1)) {
      value = value.slice(1, -1)
    }
    data[key] = value
  }
  return { data, body: source.slice(match[0].length) }
}

/**
 * Interpret one YAML-ish boolean, matching the spellings DSH's own skill
 * provider accepts.
 *
 * @param {unknown} value - raw frontmatter value.
 * @returns {boolean | undefined} the boolean, or undefined when unrecognized.
 */
function parseFlag(value) {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (['true', 'yes', 'on', '1'].includes(normalized)) return true
  if (['false', 'no', 'off', '0'].includes(normalized)) return false
  return undefined
}

/**
 * Derive the skill invocation policy from Claude's frontmatter keys.
 *
 * @param {Record<string, string | boolean>} data - parsed frontmatter.
 * @returns {{modelInvocable: boolean, userInvocable: boolean}} the policy.
 */
function invocationOf(data) {
  return {
    modelInvocable: parseFlag(data['disable-model-invocation']) !== true,
    userInvocable: parseFlag(data['user-invocable']) !== false,
  }
}

/**
 * Collapse whitespace and cap a description.
 *
 * @param {unknown} value - raw description text.
 * @returns {string} one bounded line, or an empty string.
 */
function cleanDescription(value) {
  if (typeof value !== 'string') return ''
  const collapsed = value.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= MAX_DESCRIPTION) return collapsed
  return `${collapsed.slice(0, MAX_DESCRIPTION - 1).trimEnd()}…`
}

/**
 * Take the first meaningful line of a skill or agent body as a description.
 *
 * @param {string} body - markdown body without frontmatter.
 * @returns {string} the first line without heading marks, or an empty string.
 */
function firstBodyLine(body) {
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.replace(/^[#>*\-\s]+/, '').trim()
    if (trimmed.length > 0) return cleanDescription(trimmed)
  }
  return ''
}

/**
 * Read a UTF-8 file, treating every failure as "not there".
 *
 * @param {string} file - absolute path.
 * @returns {Promise<string | undefined>} the text, or undefined.
 */
async function readTextOrUndefined(file) {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Check whether a path is a directory without throwing.
 *
 * @param {string} path - absolute path.
 * @returns {Promise<boolean>} whether it is a directory.
 */
async function isDirectory(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * List a directory as Dirent records, treating every failure as empty.
 *
 * @param {string} path - absolute directory path.
 * @returns {Promise<import('node:fs').Dirent[] | {name: string}[]>} the entries.
 */
async function listDirectory(path) {
  try {
    return await readdir(path, { withFileTypes: true })
  } catch {
    return []
  }
}

/**
 * Collect the `.claude` directories that apply to a working directory.
 *
 * @param {string} cwd - the session's working directory.
 * @param {{userLevel: boolean}} options - resolved options.
 * @returns {Promise<Array<{dir: string, claudeDir: string, rank: number}>>} nearest-first candidates.
 */
async function findClaudeDirectories(cwd, options) {
  const found = []
  const visited = new Set()
  let current = resolve(cwd)
  for (;;) {
    if (visited.has(current)) break
    visited.add(current)
    const claudeDir = join(current, '.claude')
    if (await isDirectory(claudeDir)) {
      found.push({ dir: current, claudeDir, rank: 100 + found.length * 10 })
    }
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  if (options.userLevel === false) return found
  const home = homedir()
  const userClaude = join(home, '.claude')
  if (await isDirectory(userClaude) && !found.some((entry) => entry.claudeDir === userClaude)) {
    found.push({ dir: home, claudeDir: userClaude, rank: 900 })
  }
  return found
}

/**
 * Build one skill or agent entry from an instruction file.
 *
 * @param {{file: string, kind: 'skill' | 'agent', fallbackName: string, rank: number, agentPrefix: string}} input - discovery input.
 * @returns {Promise<object | undefined>} the entry, or undefined when the file is unusable.
 */
async function describeInstructionFile(input) {
  const text = await readTextOrUndefined(input.file)
  if (text === undefined) return undefined
  const { data, body } = parseFrontmatter(text)
  const baseName = normalizeName(data.name) || normalizeName(input.fallbackName)
  if (baseName.length === 0) return undefined
  const name = input.kind === 'agent' ? `${input.agentPrefix}${baseName}` : baseName
  if (!KEBAB.test(name)) return undefined
  const description = cleanDescription(data.description)
    || firstBodyLine(body)
    || (input.kind === 'agent' ? `Claude agent ${baseName}` : `Claude skill ${name}`)
  return {
    kind: input.kind,
    name,
    baseName,
    description,
    whenToUse: cleanDescription(data.whenToUse ?? data.when_to_use) || undefined,
    file: input.file,
    rank: input.rank,
    invocation: input.kind === 'agent'
      ? { modelInvocable: true, userInvocable: true }
      : invocationOf(data),
  }
}

/**
 * Scan one `.claude` directory for skills and agents.
 *
 * @param {{dir: string, claudeDir: string, rank: number}} root - one discovered root.
 * @param {{skills: boolean, agents: boolean, agentPrefix: string, maxEntries: number}} options - resolved options.
 * @param {Map<string, true>} seen - names already claimed by a nearer root.
 * @param {object[]} items - accumulator, nearest root first.
 * @param {AbortSignal | undefined} signal - lookup cancellation.
 * @returns {Promise<void>} completion.
 */
async function scanRoot(root, options, seen, items, signal) {
  if (options.skills) {
    const skillsDir = join(root.claudeDir, 'skills')
    const entries = await listDirectory(skillsDir)
    entries.sort((left, right) => String(left.name).localeCompare(String(right.name)))
    for (const entry of entries) {
      if (signal?.aborted === true || items.length >= options.maxEntries) return
      let file
      let fallbackName
      if (entry.isDirectory()) {
        file = join(skillsDir, entry.name, 'SKILL.md')
        fallbackName = entry.name
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        file = join(skillsDir, entry.name)
        fallbackName = entry.name.slice(0, -3)
      } else {
        continue
      }
      const described = await describeInstructionFile({
        file,
        kind: 'skill',
        fallbackName,
        rank: root.rank,
        agentPrefix: options.agentPrefix,
      })
      if (described === undefined || seen.has(described.name)) continue
      seen.set(described.name, true)
      items.push(described)
    }
  }
  if (options.agents) {
    const agentsDir = join(root.claudeDir, 'agents')
    const entries = await listDirectory(agentsDir)
    entries.sort((left, right) => String(left.name).localeCompare(String(right.name)))
    for (const entry of entries) {
      if (signal?.aborted === true || items.length >= options.maxEntries) return
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
      const described = await describeInstructionFile({
        file: join(agentsDir, entry.name),
        kind: 'agent',
        fallbackName: entry.name.slice(0, -3),
        rank: root.rank,
        agentPrefix: options.agentPrefix,
      })
      if (described === undefined || seen.has(described.name)) continue
      seen.set(described.name, true)
      items.push(described)
    }
  }
}

/**
 * Discover every Claude skill and agent that applies to one working directory.
 *
 * @param {string} cwd - the session's working directory.
 * @param {{skills: boolean, agents: boolean, agentPrefix: string, maxEntries: number}} options - resolved options.
 * @param {AbortSignal | undefined} [signal] - lookup cancellation.
 * @returns {Promise<{items: object[], roots: Array<{dir: string, claudeDir: string, rank: number}>}>} discovered entries and the scanned roots.
 */
export async function discover(cwd, options, signal) {
  const roots = await findClaudeDirectories(cwd, options)
  const items = []
  const seen = new Map()
  for (const root of roots) {
    if (signal?.aborted === true || items.length >= options.maxEntries) break
    await scanRoot(root, options, seen, items, signal)
  }
  return { items, roots }
}

/**
 * Compose the model-facing body of one entry.
 *
 * @param {object} entry - discovered entry.
 * @param {string} body - the file body without frontmatter.
 * @returns {string} the skill content.
 */
function renderContent(entry, body) {
  const trimmed = body.trim()
  if (entry.kind !== 'agent') return trimmed.length > 0 ? trimmed : `# ${entry.name}\n`
  const header = [
    `# Claude agent: ${entry.baseName}`,
    '',
    `This prompt is defined in \`.claude/agents/${entry.baseName}.md\` and is exposed to this session as reusable instructions.`,
    'Use it when the task matches: follow it directly, or pass it to the `subagent` tool when the work should run in a separate context.',
    '',
  ].join('\n')
  return `${header}${trimmed}`
}

/**
 * Create the skill provider for one registration.
 *
 * @param {import('@deepseek-ai/dsh-skill').SkillProviderControl} control - registration lifecycle.
 * @param {ReturnType<typeof normalizeOptions>} options - resolved options.
 * @returns {import('@deepseek-ai/dsh-skill').SkillProvider} the provider.
 */
function createProvider(control, options) {
  /** @type {Map<string, import('node:fs').FSWatcher>} */
  const watchers = new Map()
  let timer

  const closeWatchers = () => {
    for (const watcher of watchers.values()) {
      try {
        watcher.close()
      } catch {
        // A watcher already closed by the runtime needs no second report.
      }
    }
    watchers.clear()
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  const requestInvalidate = () => {
    if (timer !== undefined) return
    timer = setTimeout(() => {
      timer = undefined
      try {
        control.invalidate()
      } catch {
        // A disposed registration cannot invalidate; nothing else to do.
      }
    }, 250)
    if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
  }

  const ensureWatchers = (roots) => {
    if (!options.watch) return
    for (const root of roots) {
      if (watchers.has(root.claudeDir)) continue
      try {
        const watcher = watchDirectory(root.claudeDir, { recursive: true }, () => requestInvalidate())
        watcher.on('error', () => {
          watcher.close()
          watchers.delete(root.claudeDir)
        })
        watchers.set(root.claudeDir, watcher)
      } catch {
        // Recursive watching is unsupported on some platforms; discovery still works per request.
      }
    }
  }

  if (control.signal.aborted) closeWatchers()
  else control.signal.addEventListener('abort', closeWatchers, { once: true })

  return {
    name: PROVIDER,

    /**
     * Publish the catalog for one working directory.
     *
     * @param {{cwd?: string, signal?: AbortSignal}} lookup - registry lookup options.
     * @returns {Promise<import('@deepseek-ai/dsh-skill').SkillCandidate[]>} candidates.
     */
    async list(lookup) {
      const cwd = typeof lookup?.cwd === 'string' && lookup.cwd.length > 0 ? lookup.cwd : process.cwd()
      if (lookup?.signal?.aborted === true) return []
      try {
        const { items, roots } = await discover(cwd, options, lookup?.signal)
        ensureWatchers(roots)
        return items.map((item) => ({
          name: item.name,
          description: item.description,
          whenToUse: item.whenToUse,
          invocation: item.invocation,
          source: SOURCE,
          provider: PROVIDER,
          rank: item.rank,
          path: item.file,
          resourceBase: { kind: 'directory', path: dirname(item.file) },
          locator: { file: item.file, kind: item.kind, baseName: item.baseName },
        }))
      } catch {
        return []
      }
    },

    /**
     * Load one catalog entry from its current file contents.
     *
     * @param {import('@deepseek-ai/dsh-skill').SkillCandidate} candidate - the selected candidate.
     * @returns {Promise<import('@deepseek-ai/dsh-skill').SkillDefinition | undefined>} the loaded skill.
     */
    async get(candidate) {
      const locator = candidate.locator
      if (locator === null || typeof locator !== 'object' || typeof locator.file !== 'string') return undefined
      const text = await readTextOrUndefined(locator.file)
      if (text === undefined) return undefined
      const { body } = parseFrontmatter(text)
      return {
        name: candidate.name,
        description: candidate.description,
        whenToUse: candidate.whenToUse,
        invocation: candidate.invocation,
        source: candidate.source,
        provider: PROVIDER,
        path: locator.file,
        resourceBase: { kind: 'directory', path: dirname(locator.file) },
        content: renderContent({
          kind: locator.kind,
          name: candidate.name,
          baseName: locator.baseName,
        }, body),
      }
    },
  }
}

/** A business failure that the HTTP layer can expose as stable JSON. */
class ClaudeBridgeError extends Error {
  /**
   * @param {string} code - stable machine-readable code.
   * @param {string} message - user-facing explanation.
   * @param {number} status - HTTP status.
   */
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'ClaudeBridgeError'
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
      if (!accept(value)) throw new TypeError('claude-bridge: invalid stored record')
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

const switchRecordSchema = checkedSchema((value) => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
  && typeof value.enabled === 'boolean'
  && (value.updatedAt === undefined
    || (typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)))
))

/** Durable global switch. There is one record under {@link SWITCH_KEY}. */
const SWITCH_DOMAIN_SPEC = {
  name: SWITCH_DOMAIN,
  version: 1,
  tables: {
    [SWITCH_TABLE]: { valueSchema: switchRecordSchema },
  },
}

/** @type {WeakMap<object, Promise<any>>} */
const switchDomains = new WeakMap()

/**
 * Open (once per Cordis context) the switch storage domain.
 *
 * @param {any} ctx - Cordis context.
 * @returns {Promise<any>} the opened domain handle.
 */
async function openSwitchDomain(ctx) {
  let pending = switchDomains.get(ctx)
  if (pending !== undefined) return await pending
  const facility = service(ctx, 'storageDomain')
  if (facility === undefined || facility === null || typeof facility.open !== 'function') {
    throw new ClaudeBridgeError(
      'STORAGE_UNAVAILABLE',
      'Bridge storage is unavailable, so the Claude Bridge switch cannot be changed.',
      503,
    )
  }
  pending = Promise.resolve(facility.open(SWITCH_DOMAIN_SPEC))
  switchDomains.set(ctx, pending)
  try {
    return await pending
  } catch (error) {
    switchDomains.delete(ctx)
    throw error
  }
}

/**
 * Read the global switch, defaulting an absent record to off.
 *
 * @param {any} domain - opened storage domain.
 * @returns {{enabled: boolean, updatedAt: number}} normalized record.
 */
function readSwitchRecord(domain) {
  const stored = domain.table(SWITCH_TABLE).get(SWITCH_KEY)
  if (stored === undefined || stored === null) return { enabled: false, updatedAt: 0 }
  return {
    enabled: stored.enabled === true,
    updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : 0,
  }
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
        writeJson(response, 403, { ok: false, code: 'FORBIDDEN', message: 'Only the local DSH page may change the Claude Bridge switch.' })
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
      if (error instanceof ClaudeBridgeError) {
        writeJson(response, error.status, { ok: false, code: error.code, message: error.message })
      } else {
        writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Could not update the Claude Bridge switch.' })
      }
    } finally {
      if (controller !== undefined) response.off('close', onClose)
    }
  }
}

/**
 * Create the route handlers. Exported so the self-test can drive the real HTTP
 * layer without installing the bundle.
 *
 * @param {{state: () => {enabled: boolean}, setEnabled: (enabled: unknown) => Promise<{enabled: boolean}>}} control - switch operations.
 * @returns {Record<string, Function>} handlers keyed by endpoint suffix.
 */
export function createRouteHandlers(control) {
  return {
    state: makeHandler('POST', async () => control.state()),
    enable: makeHandler('POST', async (body) => await control.setEnabled(body?.enabled)),
  }
}

/**
 * Host plugin entry: publish the Claude project catalog through the skill
 * registry while the global switch is on. The switch lives in DSH storage and
 * defaults to off; changing it registers or unregisters the provider at once.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin context.
 * @param {unknown} config - the Loader row config.
 * @returns {Promise<void>}
 */
export async function apply(ctx, config) {
  const options = normalizeOptions(config)
  const webServer = service(ctx, 'webServer')
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    throw new Error('claude-bridge: the DSH web server service is unavailable')
  }
  const domain = await openSwitchDomain(ctx)
  let enabled = readSwitchRecord(domain).enabled
  /** @type {(() => void) | undefined} */
  let disposeProvider
  let queue = Promise.resolve()

  const stopProvider = () => {
    if (disposeProvider === undefined) return
    const dispose = disposeProvider
    disposeProvider = undefined
    try {
      dispose()
    } catch {
      // A provider already disposed by the runtime needs no second removal.
    }
  }

  const startProvider = () => {
    if (disposeProvider !== undefined) return
    disposeProvider = ctx.skills.registerProvider((control) => createProvider(control, options))
  }

  const syncProvider = () => {
    if (enabled) startProvider()
    else stopProvider()
  }

  const control = {
    state() {
      return { enabled }
    },
    setEnabled(next) {
      if (typeof next !== 'boolean') {
        return Promise.reject(new ClaudeBridgeError('BAD_REQUEST', 'The enabled field must be a boolean.', 400))
      }
      const run = queue.then(async () => {
        if (next === enabled) return { enabled }
        await domain.table(SWITCH_TABLE).put(SWITCH_KEY, { enabled: next, updatedAt: Date.now() })
        enabled = next
        syncProvider()
        return { enabled }
      })
      queue = run.catch(() => {})
      return run
    },
  }

  for (const [name, handler] of Object.entries(createRouteHandlers(control))) {
    ctx.effect(
      () => webServer.register({ kind: 'exact', path: `${API_BASE}/${name}`, auth: 'anonymous', handler }),
      `claude-bridge: ${name} route`,
    )
  }

  ctx.effect(() => async () => {
    stopProvider()
    switchDomains.delete(ctx)
    try {
      await domain.close()
    } catch {
      // Storage already closed by the runtime needs no second close.
    }
  }, 'claude-bridge: switch storage')

  syncProvider()
}
