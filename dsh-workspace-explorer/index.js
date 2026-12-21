/**
 * Workspace explorer — host half.
 *
 * The built-in workspace file API is deliberately read-only, so this plugin
 * contributes the two local, same-origin endpoints its right-sidebar editor
 * needs:
 *
 * - `POST /api/dsh-workspace-explorer/read` reads one complete UTF-8 file from
 *   the calling Session's workspace and returns a content hash for optimistic
 *   concurrency control;
 * - `POST /api/dsh-workspace-explorer/write` saves an edited file, refusing a
 *   stale base hash unless the user explicitly chose to overwrite it.
 *
 * Paths are never trusted from the browser: the Session's workspace root comes
 * from DSH's `workspaceFiles.scopeOf()`, and both the root and the target are
 * canonicalized before the containment check. Only existing regular files
 * inside that root can be read or changed.
 *
 * @module @local/dsh-workspace-explorer
 */
import { createHash } from 'node:crypto'
import { readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { TextDecoder } from 'node:util'

export const inject = ['webServer', 'workspaceFiles']

const PREFIX = '/api/dsh-workspace-explorer'
export const READ_PATH = `${PREFIX}/read`
export const WRITE_PATH = `${PREFIX}/write`
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_BODY_BYTES = 16 * 1024 * 1024
const MAX_SESSION_ID_LENGTH = 200

/** A failure the local endpoints report as a stable code plus a readable message. */
export class ExplorerError extends Error {
  /**
   * @param {string} code - machine-readable failure code.
   * @param {string} message - user-readable explanation.
   * @param {number} httpStatus - HTTP status for the response.
   */
  constructor(code, message, httpStatus) {
    super(message)
    this.name = 'ExplorerError'
    this.code = code
    this.httpStatus = httpStatus
  }
}

/** @param {Uint8Array} bytes @returns {string} hex SHA-256 freshness token. */
function versionOf(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** @param {unknown} value - candidate Session id. @returns {boolean} whether it is plausible. */
function isSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_SESSION_ID_LENGTH
    && /^[A-Za-z0-9._:-]+$/.test(value)
}

/**
 * Whether a canonical target sits strictly below a canonical root.
 * @param {string} root - canonical workspace root.
 * @param {string} target - canonical file path.
 * @returns {boolean} true only for a descendant, never the root itself.
 */
function isStrictlyInside(root, target) {
  const rel = relative(root, target)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/**
 * Translate filesystem failures into stable, safe endpoint errors.
 * @param {unknown} error - thrown value.
 * @returns {ExplorerError} endpoint error.
 */
function filesystemError(error) {
  const code = error !== null && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'ENOENT' || code === 'ENOTDIR') {
    return new ExplorerError('NOT_FOUND', 'Файл не найден. Возможно, его переместили или удалили.', 404)
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return new ExplorerError('PERMISSION_DENIED', 'Нет доступа к файлу.', 403)
  }
  if (code === 'EBUSY') {
    return new ExplorerError('FILE_BUSY', 'Файл сейчас занят другой программой.', 409)
  }
  return new ExplorerError('FS_ERROR', 'Не удалось выполнить операцию с файлом.', 500)
}

/**
 * Resolve the one regular file the request may touch inside the Session's workspace.
 * @param {any} ctx - Host context carrying workspaceFiles.
 * @param {unknown} sessionId - Session identity supplied by the browser.
 * @param {unknown} filePath - absolute path supplied by the browser.
 * @returns {Promise<{root: string, target: string, info: import('node:fs').Stats, relativePath: string}>} canonical target.
 */
async function resolveWorkspaceFile(ctx, sessionId, filePath) {
  if (!isSessionId(sessionId)) {
    throw new ExplorerError('BAD_SESSION', 'Некорректный идентификатор сессии.', 400)
  }
  if (typeof filePath !== 'string' || filePath.length === 0 || filePath.length > 32768 || filePath.includes('\0')) {
    throw new ExplorerError('BAD_PATH', 'Некорректный путь к файлу.', 400)
  }
  if (!isAbsolute(filePath)) {
    throw new ExplorerError('BAD_PATH', 'Ожидался абсолютный путь к файлу.', 400)
  }
  let scope
  try {
    scope = await ctx.workspaceFiles.scopeOf(sessionId)
  } catch {
    scope = undefined
  }
  if (scope === undefined || scope === null || typeof scope.workspaceRoot !== 'string' || scope.workspaceRoot.length === 0) {
    throw new ExplorerError('UNKNOWN_WORKSPACE', 'Рабочее пространство выбранной сессии не найдено.', 404)
  }
  let root
  let target
  try {
    root = await realpath(scope.workspaceRoot)
    target = await realpath(resolve(filePath))
  } catch (error) {
    throw filesystemError(error)
  }
  if (target === root) {
    throw new ExplorerError('NOT_FILE', 'Это не обычный файл.', 400)
  }
  if (!isStrictlyInside(root, target)) {
    throw new ExplorerError('OUTSIDE_WORKSPACE', 'Этот файл находится вне рабочего пространства сессии.', 403)
  }
  let info
  try {
    info = await stat(target)
  } catch (error) {
    throw filesystemError(error)
  }
  if (!info.isFile()) {
    throw new ExplorerError('NOT_FILE', 'Это не обычный файл.', 400)
  }
  return {
    root,
    target,
    info,
    relativePath: relative(root, target).split(sep).join('/'),
  }
}

/**
 * Read one complete UTF-8 text file for the editor.
 * @param {any} ctx - Host context carrying workspaceFiles.
 * @param {unknown} sessionId - Session identity.
 * @param {unknown} filePath - absolute file path inside that Session's workspace.
 * @returns {Promise<any>} editable text plus line-ending, BOM and version metadata.
 */
export async function readWorkspaceFile(ctx, sessionId, filePath) {
  const { target, relativePath, info } = await resolveWorkspaceFile(ctx, sessionId, filePath)
  let bytes
  try {
    if (info.size > MAX_FILE_BYTES) {
      const limitMb = Math.round(MAX_FILE_BYTES / 1024 / 1024)
      throw new ExplorerError('TOO_LARGE', `Файл больше ${limitMb} МБ и не может быть открыт в этом редакторе.`, 413)
    }
    bytes = await readFile(target)
  } catch (error) {
    if (error instanceof ExplorerError) throw error
    throw filesystemError(error)
  }
  if (bytes.length > MAX_FILE_BYTES) {
    const limitMb = Math.round(MAX_FILE_BYTES / 1024 / 1024)
    throw new ExplorerError('TOO_LARGE', `Файл больше ${limitMb} МБ и не может быть открыт в этом редакторе.`, 413)
  }
  if (bytes.includes(0)) {
    throw new ExplorerError('BINARY', 'Это двоичный файл: текстовый редактор не может его открыть.', 415)
  }
  const bom = bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF
  const body = bom ? bytes.subarray(3) : bytes
  let decoded
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(body)
  } catch {
    throw new ExplorerError('NOT_UTF8', 'Файл не является текстом UTF-8. Редактор поддерживает только UTF-8.', 415)
  }
  const normalized = decoded.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const eol = decoded.includes('\r\n') ? '\r\n' : '\n'
  return {
    ok: true,
    path: target,
    relativePath,
    text: normalized,
    eol,
    bom,
    version: versionOf(bytes),
    size: bytes.length,
    mtimeMs: info.mtimeMs,
  }
}

/**
 * Save an edited text file with optimistic concurrency control.
 * @param {any} ctx - Host context carrying workspaceFiles.
 * @param {any} input - sessionId, filePath, text, baseVersion, bom and optional force.
 * @returns {Promise<any>} the new version, size and modification time.
 */
export async function writeWorkspaceFile(ctx, input) {
  const body = input !== null && typeof input === 'object' ? input : {}
  const sessionId = body.sessionId
  const text = body.text
  if (typeof text !== 'string') {
    throw new ExplorerError('BAD_BODY', 'Поле text должно быть строкой.', 400)
  }
  if (body.baseVersion !== undefined && typeof body.baseVersion !== 'string') {
    throw new ExplorerError('BAD_BODY', 'Поле baseVersion должно быть строкой.', 400)
  }
  const { target } = await resolveWorkspaceFile(ctx, sessionId, body.filePath)
  let current
  try {
    current = await readFile(target)
  } catch (error) {
    throw filesystemError(error)
  }
  const currentVersion = versionOf(current)
  if (body.force !== true && body.baseVersion !== currentVersion) {
    throw new ExplorerError('CONFLICT', 'Файл на диске изменился после открытия. Выберите: перезаписать или загрузить новую версию.', 409)
  }
  const payload = Buffer.from(`${body.bom === true ? '\uFEFF' : ''}${text}`, 'utf8')
  if (payload.length > MAX_FILE_BYTES) {
    const limitMb = Math.round(MAX_FILE_BYTES / 1024 / 1024)
    throw new ExplorerError('TOO_LARGE', `Сохранённый файл превысит лимит ${limitMb} МБ.`, 413)
  }
  try {
    await writeFile(target, payload)
    const info = await stat(target)
    return { ok: true, version: versionOf(payload), size: payload.length, mtimeMs: info.mtimeMs }
  } catch (error) {
    throw filesystemError(error)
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
 * Build one guarded JSON endpoint.
 * @param {any} ctx - Host context passed to the operation.
 * @param {(ctx: any, body: any) => Promise<any>} operation - business operation.
 * @returns {(request: any, response: any) => Promise<void>} HTTP route handler.
 */
function route(ctx, operation) {
  return async (request, response) => {
    try {
      if (!isLoopbackRequest(request) || !isSameOriginRequest(request)) {
        writeJson(response, 403, { ok: false, code: 'FORBIDDEN', message: 'Только локальный запрос с того же источника.' })
        return
      }
      if ((request.method ?? 'GET') !== 'POST') {
        writeJson(response, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Используйте POST.' })
        return
      }
      const body = await readJsonBody(request)
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        writeJson(response, 400, { ok: false, code: 'BAD_BODY', message: 'Ожидалось JSON-тело запроса.' })
        return
      }
      try {
        writeJson(response, 200, await operation(ctx, body))
      } catch (error) {
        if (error instanceof ExplorerError) {
          writeJson(response, error.httpStatus, { ok: false, code: error.code, message: error.message })
        } else {
          writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Внутренняя ошибка редактора.' })
        }
      }
    } catch {
      if (!response.headersSent) {
        writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Внутренняя ошибка редактора.' })
      } else if (!response.writableEnded) {
        try { response.end() } catch { /* socket gone */ }
      }
    }
  }
}

/**
 * Register the two local endpoints. The UI bundle is the only consumer.
 * @param {any} ctx - Host Cordis context.
 */
export function apply(ctx) {
  // These are browser routes rather than Remote endpoints. Admission is
  // anonymous only at the carrier layer; each handler independently enforces a
  // loopback socket and a same-origin browser request before touching a file.
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: READ_PATH,
      auth: 'anonymous',
      handler: route(ctx, (host, body) => readWorkspaceFile(host, body.sessionId, body.filePath)),
    }),
    'workspace-explorer: read route',
  )
  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: WRITE_PATH, auth: 'anonymous', handler: route(ctx, writeWorkspaceFile) }),
    'workspace-explorer: write route',
  )
}
