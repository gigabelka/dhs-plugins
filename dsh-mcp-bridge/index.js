/**
 * MCP Project Bridge — host half.
 *
 * Reads the `.mcp.json` files of the projects this Harness has open, connects
 * every declared MCP server, and publishes each server tool to the model under
 * the stable name `mcp__<server>__<tool>`.
 *
 * The bridge owns no configuration of its own beyond the row config: `.mcp.json`
 * stays the single source of truth, exactly as in Claude Code and Codex. Editing
 * that file reconnects the affected servers without a restart; a failed server
 * is retried with a bounded backoff and keeps its error visible in the panel.
 *
 * Live state is written to one JSON file under the OS temp directory and
 * published into the page as `window.__DSH_MCP_BRIDGE__` at load, so the
 * sidebar panel can render it without a private Host RPC.
 *
 * @module @local/dsh-mcp-bridge
 */
import { createHash } from 'node:crypto'
import { watch } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import {
  buildToolName,
  callTool,
  createTransport,
  listTools,
  parseMcpJson,
  resultToText,
  sanitizeInputSchema,
  serverSignature,
} from './mcp-client.js'

/** Services this host half cannot work without. */
export const inject = ['tools', 'webServer', 'storageDomain']

/** Base path of the same-origin switch endpoints. */
const API_BASE = '/api/dsh-mcp-bridge'
/** Durable storage domain for the global bridge switch. */
const SWITCH_DOMAIN = 'mcp_bridge_switch'
/** Table and key that hold the single global switch record. */
const SWITCH_TABLE = 'settings'
const SWITCH_KEY = 'state'
/** Bound for one HTTP JSON body. */
const MAX_BODY_BYTES = 32 * 1024

/** Package identity recorded in the status document. */
const PLUGIN_NAME = '@local/dsh-mcp-bridge'
const PLUGIN_VERSION = '1.0.0'
/** Global the Client half reads at page load. */
const STATUS_GLOBAL = '__DSH_MCP_BRIDGE__'
/** Config document name used by every MCP-aware coding tool. */
const CONFIG_NAME = '.mcp.json'
/** How many failure messages a snapshot keeps. */
const MAX_WARNINGS = 20
/** Bound for one tool description sent to the model. */
const MAX_DESCRIPTION = 1024

/**
 * Whether a value is a non-array object.
 *
 * @param {unknown} value - candidate.
 * @returns {value is Record<string, any>} the narrowing result.
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Read one error's message.
 *
 * @param {unknown} error - thrown value.
 * @returns {string} a one-line message.
 */
function errorMessage(error) {
  if (error instanceof Error) return error.message
  return typeof error === 'string' ? error : JSON.stringify(error)
}

/**
 * Serialize a value for an inline `<script>` without breaking out of it.
 *
 * @param {unknown} value - JSON-serializable value.
 * @returns {string} script-safe JSON.
 */
function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/**
 * Resolve the row config into a complete option set. The bundle declares no
 * Config schema, so every field is optional and unknown fields are ignored.
 *
 * @param {unknown} config - the Loader row config.
 * @returns {object} resolved options.
 */
export function normalizeOptions(config) {
  const raw = isRecord(config) ? config : {}
  const strings = (value) => Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : []
  const bounded = (value, fallback, min, max) => (Number.isInteger(value) && value >= min
    ? Math.min(value, max)
    : fallback)
  return {
    projects: strings(raw.projects).map((item) => resolve(item)),
    files: strings(raw.files).map((item) => resolve(item)),
    workspaces: raw.workspaces !== false,
    watch: raw.watch !== false,
    reconnect: raw.reconnect !== false,
    maxServers: bounded(raw.maxServers, 12, 1, 64),
    maxToolsPerServer: bounded(raw.maxToolsPerServer, 64, 1, 400),
    maxReconnectAttempts: bounded(raw.maxReconnectAttempts, 5, 0, 20),
    connectTimeoutMs: bounded(raw.connectTimeoutMs, 45000, 2000, 300000),
    callTimeoutMs: bounded(raw.callTimeoutMs, 60000, 1000, 600000),
    enabledServers: strings(raw.enabledServers),
    disabledServers: strings(raw.disabledServers),
    env: isRecord(raw.env)
      ? Object.fromEntries(Object.entries(raw.env).filter(([, value]) => typeof value === 'string'))
      : {},
  }
}

/**
 * Collect the project directories whose `.mcp.json` should be honored: the
 * Harness default working directory, every registered workspace, and any
 * directory named in the row config.
 *
 * @param {any} ctx - the plugin context.
 * @param {ReturnType<typeof normalizeOptions>} options - resolved options.
 * @returns {Promise<string[]>} absolute directories, deduplicated.
 */
async function resolveProjectDirs(ctx, options) {
  const dirs = new Set(options.projects)
  const workingDirectory = ctx.get('workingDirectory')
  if (workingDirectory !== null && typeof workingDirectory === 'object') {
    const fallback = workingDirectory.defaultDirectory
    if (typeof fallback === 'string' && fallback.length > 0) dirs.add(resolve(fallback))
  }
  const registry = ctx.get('workspaceRegistry')
  if (options.workspaces && registry !== null && typeof registry === 'object' && typeof registry.list === 'function') {
    try {
      const workspaces = await registry.list()
      for (const workspace of Array.isArray(workspaces) ? workspaces : []) {
        const path = isRecord(workspace)
          ? workspace.path ?? workspace.directory ?? workspace.root ?? workspace.cwd
          : undefined
        if (typeof path === 'string' && path.length > 0) dirs.add(resolve(path))
      }
    } catch {
      // A registry that is not ready yet only means fewer candidates this round.
    }
  }
  return [...dirs]
}

/**
 * Read every candidate `.mcp.json` and merge its servers, first declaration
 * winning on a duplicate name.
 *
 * @param {string[]} paths - absolute candidate files.
 * @param {NodeJS.ProcessEnv} env - environment for `$VAR` expansion.
 * @returns {Promise<{files: object[], servers: object[], warnings: string[]}>} the merged plan.
 */
async function loadConfigFiles(paths, env) {
  const files = []
  const servers = []
  const warnings = []
  const claimed = new Map()
  for (const path of paths) {
    let text
    try {
      text = await readFile(path, 'utf8')
    } catch {
      files.push({ path, exists: false })
      continue
    }
    try {
      const parsed = parseMcpJson(text, { source: path, env })
      files.push({ path, exists: true })
      for (const entry of parsed.servers) {
        const owner = claimed.get(entry.name)
        if (owner !== undefined) {
          warnings.push(`server "${entry.name}" is declared in ${owner} and again in ${path}; the first declaration wins`)
          continue
        }
        claimed.set(entry.name, path)
        servers.push({ ...entry, source: path, signature: serverSignature(entry) })
      }
      warnings.push(...parsed.warnings)
    } catch (error) {
      files.push({ path, exists: true, error: errorMessage(error) })
    }
  }
  return { files, servers, warnings }
}

/**
 * Create the plugin runtime: discovery, connections, tool registration, status.
 *
 * @param {any} ctx - the plugin context.
 * @param {ReturnType<typeof normalizeOptions>} options - resolved options.
 * @returns {object} the runtime handle.
 */
function createRuntime(ctx, options) {
  /** @type {Map<string, object>} */
  const servers = new Map()
  /** @type {Set<string>} */
  const usedToolNames = new Set()
  /** @type {Array<{path: string, exists: boolean, error?: string}>} */
  let files = []
  /** @type {string[]} */
  const warnings = []
  /** @type {Map<string, import('node:fs').FSWatcher>} */
  const watchers = new Map()
  /** @type {Set<NodeJS.Timeout>} */
  const timers = new Set()
  /** @type {string[]} */
  let projectDirs = []
  let statusFile
  let statusDir
  let disposed = false
  let queue = Promise.resolve()
  let reloadTimer
  let publishTimer
  let writeChain = Promise.resolve()
  /** @type {Array<() => void>} */
  const detachListeners = []

  /**
   * Record one warning without growing without bound.
   *
   * @param {string} message - the warning.
   * @returns {void}
   */
  const warn = (message) => {
    warnings.push(message)
    if (warnings.length > MAX_WARNINGS * 2) warnings.splice(0, warnings.length - MAX_WARNINGS)
  }

  /**
   * Build the status document read by the sidebar panel.
   *
   * @returns {object} the snapshot.
   */
  const snapshot = () => {
    const list = [...servers.values()]
      .map((runtime) => ({
        name: runtime.entry.name,
        transport: runtime.entry.transport,
        source: runtime.source,
        disabled: runtime.entry.disabled === true,
        status: runtime.status,
        toolCount: runtime.tools.length,
        tools: runtime.tools.map((tool) => ({
          name: tool.name,
          raw: tool.raw,
          description: tool.description,
        })),
        error: runtime.error,
        attempts: runtime.attempts,
        connectedAt: runtime.connectedAt,
        serverInfo: runtime.serverInfo,
        instructions: typeof runtime.instructions === 'string' && runtime.instructions.length > 0
          ? runtime.instructions.slice(0, 400)
          : undefined,
      }))
      .sort((left, right) => left.name.localeCompare(right.name))
    return {
      version: 1,
      plugin: { name: PLUGIN_NAME, version: PLUGIN_VERSION },
      generatedAt: Date.now(),
      projectDirs,
      files,
      servers: list,
      warnings: warnings.slice(-MAX_WARNINGS),
      totals: {
        servers: list.length,
        ready: list.filter((server) => server.status === 'ready').length,
        tools: list.reduce((sum, server) => sum + server.toolCount, 0),
      },
    }
  }

  /**
   * Publish the current snapshot to the status file and the page injection.
   *
   * @returns {void}
   */
  const publishSoon = () => {
    if (disposed || publishTimer !== undefined) return
    publishTimer = setTimeout(() => {
      publishTimer = undefined
      const data = snapshot()
      if (statusFile === undefined || statusDir === undefined) return
      writeChain = writeChain
        .then(async () => {
          await mkdir(statusDir, { recursive: true })
          const staging = `${statusFile}.tmp`
          await writeFile(staging, JSON.stringify(data), 'utf8')
          await rename(staging, statusFile)
        })
        .catch((error) => {
          warn(`status file could not be written: ${errorMessage(error)}`)
        })
    }, 120)
    timers.add(publishTimer)
  }

  /**
   * Payload injected into the page for first paint.
   *
   * @returns {object | undefined} the payload.
   */
  const buildPayload = () => {
    if (statusFile === undefined) return undefined
    return { version: 1, statusFile, snapshot: snapshot() }
  }

  /**
   * Drop every tool one server registered.
   *
   * @param {object} runtime - the server runtime.
   * @returns {void}
   */
  const disposeTools = (runtime) => {
    for (const dispose of runtime.disposers) {
      try {
        dispose()
      } catch {
        // A registration that is already gone needs no second removal.
      }
    }
    runtime.disposers = []
    for (const tool of runtime.tools) usedToolNames.delete(tool.name)
    runtime.tools = []
    usedToolNames.clear()
    for (const other of servers.values()) {
      if (other === runtime) continue
      for (const tool of other.tools) usedToolNames.add(tool.name)
    }
  }

  /**
   * Pick a model-facing name that no other server already claimed.
   *
   * @param {string} serverName - namespace.
   * @param {string} rawName - the server's own tool name.
   * @returns {string} the unique name.
   */
  const uniqueToolName = (serverName, rawName) => {
    const base = buildToolName(serverName, rawName)
    if (!usedToolNames.has(base)) return base
    for (let index = 2; index < 100; index += 1) {
      const candidate = `${base.slice(0, 61)}_${index}`
      if (!usedToolNames.has(candidate)) return candidate
    }
    return `${base.slice(0, 55)}_${Date.now().toString(36).slice(-6)}`
  }

  /**
   * Describe one remote tool for the model.
   *
   * @param {string} serverName - namespace.
   * @param {object} tool - the remote tool definition.
   * @returns {string} the description.
   */
  const describeTool = (serverName, tool) => {
    const base = typeof tool.description === 'string' && tool.description.trim().length > 0
      ? tool.description.trim()
      : typeof tool.title === 'string' && tool.title.trim().length > 0
        ? tool.title.trim()
        : `MCP tool "${tool.name}"`
    const prefix = `[MCP ${serverName}] `
    const room = Math.max(MAX_DESCRIPTION - prefix.length, 64)
    return `${prefix}${base.length > room ? `${base.slice(0, room - 1)}…` : base}`
  }

  /**
   * Register one server tool with the Harness tool registry.
   *
   * @param {object} runtime - the server runtime.
   * @param {{tool: object, publicName: string}} input - the registration input.
   * @returns {void}
   */
  const registerTool = (runtime, input) => {
    const registry = ctx.get('tools') ?? ctx.tools
    if (registry === null || registry === undefined) return
    const { tool, publicName } = input
    const rawName = tool.name
    const entry = runtime.entry
    try {
      const dispose = registry.register({
        name: publicName,
        description: describeTool(entry.name, tool),
        parameters: sanitizeInputSchema(tool.inputSchema),
        output: {
          schema: { type: 'string' },
          render: (_args, value) => [{
            type: 'text',
            text: typeof value === 'string' ? value : JSON.stringify(value),
          }],
        },
        execute: async (args, exec) => {
          const current = servers.get(entry.name)
          if (current === undefined || current.transport === undefined) {
            throw new Error(`MCP server "${entry.name}" is not connected`)
          }
          const result = await callTool(current.transport, rawName, isRecord(args) ? args : {}, {
            signal: exec.signal,
            timeoutMs: entry.toolCallTimeoutMs ?? options.callTimeoutMs,
          })
          if (isRecord(result) && result.isError === true) throw new Error(resultToText(result))
          return resultToText(result)
        },
      })
      runtime.disposers.push(dispose)
      usedToolNames.add(publicName)
      runtime.tools.push({
        name: publicName,
        raw: rawName,
        description: typeof tool.description === 'string' ? tool.description.slice(0, 240) : '',
      })
    } catch (error) {
      warn(`tool "${publicName}" from server "${entry.name}" could not be registered: ${errorMessage(error)}`)
    }
  }

  /**
   * Schedule a reconnect with bounded exponential backoff.
   *
   * @param {object} runtime - the server runtime.
   * @returns {void}
   */
  const scheduleReconnect = (runtime) => {
    if (disposed || !options.reconnect) return
    if (runtime.reconnectTimer !== undefined) return
    if (runtime.attempts >= options.maxReconnectAttempts) return
    runtime.attempts += 1
    const delay = Math.min(2000 * 2 ** (runtime.attempts - 1), 30000)
    const timer = setTimeout(() => {
      runtime.reconnectTimer = undefined
      timers.delete(timer)
      void connect(runtime).catch((error) => {
        runtime.status = 'error'
        runtime.error = errorMessage(error)
        publishSoon()
      })
    }, delay)
    if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
    runtime.reconnectTimer = timer
    timers.add(timer)
  }

  /**
   * Open one server connection and register its tools.
   *
   * @param {object} runtime - the server runtime.
   * @returns {Promise<void>} completion.
   */
  async function connect(runtime) {
    if (disposed) return
    if (runtime.entry.disabled) {
      runtime.status = 'disabled'
      publishSoon()
      return
    }
    runtime.status = 'connecting'
    runtime.error = undefined
    publishSoon()

    const transport = createTransport({ ...runtime.entry, env: { ...options.env, ...runtime.entry.env } })
    runtime.transport = transport
    transport.onClose = (error) => {
      if (disposed || runtime.transport !== transport) return
      runtime.transport = undefined
      runtime.status = 'error'
      runtime.error = errorMessage(error)
      disposeTools(runtime)
      scheduleReconnect(runtime)
      publishSoon()
    }

    try {
      const handshake = await transport.start({ timeoutMs: options.connectTimeoutMs })
      if (disposed || runtime.transport !== transport) {
        transport.close()
        return
      }
      runtime.serverInfo = handshake.serverInfo
      runtime.instructions = handshake.instructions
      const tools = await listTools(transport, {})
      if (disposed || runtime.transport !== transport) return
      for (const tool of tools.slice(0, options.maxToolsPerServer)) {
        registerTool(runtime, { tool, publicName: uniqueToolName(runtime.entry.name, tool.name) })
      }
      if (tools.length > options.maxToolsPerServer) {
        warn(`server "${runtime.entry.name}" exposes ${tools.length} tools; only the first ${options.maxToolsPerServer} are published`)
      }
      runtime.status = 'ready'
      runtime.connectedAt = Date.now()
      runtime.attempts = 0
    } catch (error) {
      if (runtime.transport !== transport) {
        publishSoon()
        return
      }
      runtime.transport = undefined
      runtime.status = 'error'
      runtime.error = errorMessage(error)
      disposeTools(runtime)
      try {
        transport.close()
      } catch {
        // The transport is already failed; closing is best effort.
      }
      scheduleReconnect(runtime)
    }
    publishSoon()
  }

  /**
   * Stop one server: tools, connection, pending retry.
   *
   * @param {object} runtime - the server runtime.
   * @returns {void}
   */
  const stopServer = (runtime) => {
    if (runtime.reconnectTimer !== undefined) {
      clearTimeout(runtime.reconnectTimer)
      timers.delete(runtime.reconnectTimer)
      runtime.reconnectTimer = undefined
    }
    disposeTools(runtime)
    const transport = runtime.transport
    runtime.transport = undefined
    if (transport !== undefined) {
      try {
        transport.close()
      } catch {
        // Closing an already failed transport is a no-op.
      }
    }
  }

  /**
   * Add or drop the file and directory watchers for the current plan.
   *
   * @param {string[]} dirs - project directories.
   * @param {object[]} planFiles - the loaded files.
   * @returns {void}
   */
  const syncWatchers = (dirs, planFiles) => {
    if (!options.watch) return
    const wanted = new Set()
    for (const dir of dirs) wanted.add(`dir:${dir}`)
    for (const file of planFiles) {
      if (file.exists === true) wanted.add(`file:${file.path}`)
    }
    for (const [key, watcher] of watchers) {
      if (wanted.has(key)) continue
      try {
        watcher.close()
      } catch {
        // A watcher already closed by the platform needs no second close.
      }
      watchers.delete(key)
    }
    for (const key of wanted) {
      if (watchers.has(key)) continue
      const target = key.slice(key.indexOf(':') + 1)
      try {
        const watcher = key.startsWith('dir:')
          ? watch(target, { persistent: false }, (_event, filename) => {
            const name = typeof filename === 'string' ? filename : filename?.toString?.() ?? ''
            if (name.length === 0 || name.toLowerCase() === CONFIG_NAME) requestReload()
          })
          : watch(target, { persistent: false }, () => requestReload())
        watcher.on('error', () => {
          try {
            watcher.close()
          } catch {
            // Ignore a watcher that already died.
          }
          watchers.delete(key)
        })
        watchers.set(key, watcher)
      } catch {
        // Watching may be unsupported or the file may be gone; the reload path still works.
      }
    }
  }

  /**
   * Re-read the project configuration and reconcile live connections.
   *
   * @returns {Promise<void>} completion.
   */
  async function reload() {
    if (disposed) return
    projectDirs = await resolveProjectDirs(ctx, options)
    if (disposed) return
    if (statusFile === undefined) {
      const slug = createHash('sha1').update(projectDirs.join('|') || 'default').digest('hex').slice(0, 12)
      statusDir = join(tmpdir(), 'dsh-mcp-bridge')
      statusFile = join(statusDir, `${slug}.json`)
    }
    const candidates = [
      ...options.files,
      ...projectDirs.map((dir) => join(dir, CONFIG_NAME)),
    ]
    const unique = [...new Set(candidates)]
    const plan = await loadConfigFiles(unique, { ...process.env, ...options.env })
    if (disposed) return
    files = plan.files

    const desired = new Map()
    for (const entry of plan.servers) {
      if (options.enabledServers.length > 0 && !options.enabledServers.includes(entry.name)) continue
      if (options.disabledServers.includes(entry.name)) continue
      desired.set(entry.name, entry)
    }

    for (const [name, runtime] of [...servers]) {
      const next = desired.get(name)
      if (next !== undefined && next.signature === runtime.signature) continue
      stopServer(runtime)
      servers.delete(name)
    }

    for (const entry of desired.values()) {
      if (servers.has(entry.name)) continue
      if (servers.size >= options.maxServers) {
        warn(`server "${entry.name}" was skipped: the bridge already connects ${options.maxServers} servers`)
        continue
      }
      const runtime = {
        entry,
        source: entry.source,
        signature: entry.signature,
        status: entry.disabled ? 'disabled' : 'idle',
        tools: [],
        disposers: [],
        error: undefined,
        attempts: 0,
        connectedAt: undefined,
        serverInfo: undefined,
        instructions: '',
        transport: undefined,
        reconnectTimer: undefined,
      }
      servers.set(entry.name, runtime)
      if (!entry.disabled) {
        void connect(runtime).catch((error) => {
          warn(`server "${entry.name}" failed: ${errorMessage(error)}`)
          publishSoon()
        })
      }
    }

    for (const warning of plan.warnings) warn(warning)
    syncWatchers(projectDirs, plan.files)
    publishSoon()
  }

  /**
   * Queue one reload; overlapping requests collapse into the next one.
   *
   * @returns {void}
   */
  function requestReload() {
    if (disposed || reloadTimer !== undefined) return
    reloadTimer = setTimeout(() => {
      reloadTimer = undefined
      timers.delete(reloadTimer)
      queue = queue.then(reload).catch((error) => {
        warn(`reload failed: ${errorMessage(error)}`)
        publishSoon()
      })
    }, 300)
    timers.add(reloadTimer)
  }

  return {
    /**
     * Start discovery, connections, and watchers.
     *
     * @returns {void}
     */
    start() {
      queue = queue.then(reload).catch((error) => {
        warn(`startup failed: ${errorMessage(error)}`)
        publishSoon()
      })
      // Sessions opened later may live in other workspaces with their own file.
      const offCreated = ctx.on('agent/created', () => requestReload())
      if (typeof offCreated === 'function') detachListeners.push(offCreated)
      const offReload = ctx.on('app-boot/config-reload', () => requestReload())
      if (typeof offReload === 'function') detachListeners.push(offReload)
    },

    /** @returns {object | undefined} the page injection payload. */
    payload() {
      return disposed ? undefined : buildPayload()
    },

    /** @returns {object} the current status document. */
    snapshot,

    /** Stop everything this runtime owns. */
    dispose() {
      if (disposed) return
      disposed = true
      for (const off of detachListeners.splice(0)) {
        try {
          off()
        } catch {
          // A listener already removed by the runtime needs no second removal.
        }
      }
      for (const timer of timers) {
        try {
          clearTimeout(timer)
        } catch {
          // Ignore a timer that already fired.
        }
      }
      timers.clear()
      for (const watcher of watchers.values()) {
        try {
          watcher.close()
        } catch {
          // Ignore a watcher that already closed.
        }
      }
      watchers.clear()
      for (const runtime of servers.values()) stopServer(runtime)
      servers.clear()
    },
  }
}

/** A business failure that the HTTP layer can expose as stable JSON. */
class McpBridgeError extends Error {
  /**
   * @param {string} code - stable machine-readable code.
   * @param {string} message - user-facing explanation.
   * @param {number} status - HTTP status.
   */
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'McpBridgeError'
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
      if (!accept(value)) throw new TypeError('mcp-bridge: invalid stored record')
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
    throw new McpBridgeError(
      'STORAGE_UNAVAILABLE',
      'Bridge storage is unavailable, so the MCP Bridge switch cannot be changed.',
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
        writeJson(response, 403, { ok: false, code: 'FORBIDDEN', message: 'Only the local DSH page may change the MCP Bridge switch.' })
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
      if (error instanceof McpBridgeError) {
        writeJson(response, error.status, { ok: false, code: error.code, message: error.message })
      } else {
        writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Could not update the MCP Bridge switch.' })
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
 * @param {{state: () => {enabled: boolean}, setEnabled: (enabled: unknown) => Promise<{enabled: boolean}>, status: () => {enabled: boolean, snapshot?: object}}} control - switch and status operations.
 * @returns {Record<string, Function>} handlers keyed by endpoint suffix.
 */
export function createRouteHandlers(control) {
  return {
    state: makeHandler('POST', async () => control.state()),
    enable: makeHandler('POST', async (body) => await control.setEnabled(body?.enabled)),
    status: makeHandler('POST', async () => control.status()),
  }
}

/**
 * Host plugin entry: connect the project's MCP servers and publish their tools
 * while the global switch is on. The switch lives in DSH storage and defaults
 * to off; turning it off stops connections and removes every published tool.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin context.
 * @param {unknown} config - the Loader row config.
 * @returns {Promise<void>}
 */
export async function apply(ctx, config) {
  const options = normalizeOptions(config)
  const webServer = service(ctx, 'webServer')
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    throw new Error('mcp-bridge: the DSH web server service is unavailable')
  }
  const domain = await openSwitchDomain(ctx)
  let enabled = readSwitchRecord(domain).enabled
  /** @type {ReturnType<typeof createRuntime> | undefined} */
  let runtime
  let queue = Promise.resolve()

  const startRuntime = () => {
    if (runtime !== undefined) return
    runtime = createRuntime(ctx, options)
    runtime.start()
  }

  const stopRuntime = () => {
    if (runtime === undefined) return
    const previous = runtime
    runtime = undefined
    previous.dispose()
  }

  const syncRuntime = () => {
    if (enabled) startRuntime()
    else stopRuntime()
  }

  const control = {
    state() {
      return { enabled }
    },
    status() {
      return { enabled, snapshot: runtime?.snapshot() }
    },
    setEnabled(next) {
      if (typeof next !== 'boolean') {
        return Promise.reject(new McpBridgeError('BAD_REQUEST', 'The enabled field must be a boolean.', 400))
      }
      const run = queue.then(async () => {
        if (next === enabled) return { enabled }
        await domain.table(SWITCH_TABLE).put(SWITCH_KEY, { enabled: next, updatedAt: Date.now() })
        enabled = next
        syncRuntime()
        return { enabled }
      })
      queue = run.catch(() => {})
      return run
    },
  }

  for (const [name, handler] of Object.entries(createRouteHandlers(control))) {
    ctx.effect(
      () => webServer.register({ kind: 'exact', path: `${API_BASE}/${name}`, auth: 'anonymous', handler }),
      `mcp-bridge: ${name} route`,
    )
  }

  ctx.effect(() => ctx.on('webserver/index-inject', (table) => {
    try {
      const payload = runtime?.payload()
      if (payload === undefined) return
      table.push({
        kind: 'script',
        placement: 'head',
        text: `window.${STATUS_GLOBAL}=${safeJson(payload)};`,
      })
    } catch {
      // The page still loads without the panel's first-paint snapshot.
    }
  }), 'mcp-bridge: status injection')

  ctx.effect(() => async () => {
    stopRuntime()
    switchDomains.delete(ctx)
    try {
      await domain.close()
    } catch {
      // Storage already closed by the runtime needs no second close.
    }
  }, 'mcp-bridge: switch storage')

  syncRuntime()
}
