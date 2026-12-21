/**
 * Host-half checks against a disposable temporary workspace. Run with:
 *   node selftest.mjs
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply, ExplorerError, readWorkspaceFile, writeWorkspaceFile } from './index.js'

const root = await mkdtemp(join(tmpdir(), 'dsh-workspace-explorer-'))
const outside = await mkdtemp(join(tmpdir(), 'dsh-workspace-explorer-outside-'))
const sessionId = 'session-test-1'
const ctx = { workspaceFiles: { async scopeOf(id) { return id === sessionId ? { sessionId: id, workspaceRoot: root } : undefined } } }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

try {
  await mkdir(join(root, 'src'), { recursive: true })
  const crlfPath = join(root, 'src', 'notes.txt')
  const original = Buffer.from('\uFEFFone\r\ntwo\r\n', 'utf8')
  await writeFile(crlfPath, original)
  const jsPath = join(root, 'index.js')
  await writeFile(jsPath, 'export const value = 1\n', 'utf8')
  const binaryPath = join(root, 'binary.bin')
  await writeFile(binaryPath, Buffer.from([0x61, 0x00, 0x62]))
  const invalidPath = join(root, 'invalid.txt')
  await writeFile(invalidPath, Buffer.from([0xC3, 0x28]))
  const bigPath = join(root, 'big.txt')
  await writeFile(bigPath, 'x'.repeat(2 * 1024 * 1024 + 1), 'utf8')
  const outsidePath = join(outside, 'outside.txt')
  await writeFile(outsidePath, 'outside\n', 'utf8')

  // Read preserves the freshness token and exposes editable LF text plus original EOL/BOM choices.
  const crlf = await readWorkspaceFile(ctx, sessionId, crlfPath)
  assert.equal(crlf.ok, true)
  assert.equal(crlf.text, 'one\ntwo\n')
  assert.equal(crlf.eol, '\r\n')
  assert.equal(crlf.bom, true)
  assert.equal(crlf.version, sha(original))
  assert.equal(crlf.relativePath, 'src/notes.txt')
  assert.equal(crlf.path, crlfPath)
  const lf = await readWorkspaceFile(ctx, sessionId, jsPath)
  assert.equal(lf.text, 'export const value = 1\n')
  assert.equal(lf.eol, '\n')
  assert.equal(lf.bom, false)

  // Save writes the edited bytes and advances the version.
  const saved = await writeWorkspaceFile(ctx, {
    sessionId, filePath: crlfPath, text: 'one\r\nTWO\r\n', baseVersion: crlf.version, bom: true,
  })
  const expected = Buffer.from('\uFEFFone\r\nTWO\r\n', 'utf8')
  assert.equal(saved.ok, true)
  assert.equal(saved.version, sha(expected))
  assert.equal(saved.size, expected.length)
  assert.deepEqual(await readFile(crlfPath), expected)

  // A stale hash is refused and does not alter disk.
  await assert.rejects(
    writeWorkspaceFile(ctx, { sessionId, filePath: crlfPath, text: 'stale\r\n', baseVersion: crlf.version }),
    error => error instanceof ExplorerError && error.code === 'CONFLICT' && error.httpStatus === 409,
  )
  assert.deepEqual(await readFile(crlfPath), expected)

  // Explicit overwrite is the only way past a stale hash.
  const forced = await writeWorkspaceFile(ctx, {
    sessionId, filePath: crlfPath, text: 'forced\r\n', baseVersion: crlf.version, bom: false, force: true,
  })
  const forcedBytes = Buffer.from('forced\r\n', 'utf8')
  assert.equal(forced.version, sha(forcedBytes))
  assert.deepEqual(await readFile(crlfPath), forcedBytes)

  // Only regular UTF-8 text under the Session root is accepted.
  const rejectsWith = async (promise, code) => assert.rejects(promise, error => error instanceof ExplorerError && error.code === code)
  await rejectsWith(readWorkspaceFile(ctx, 'unknown-session', jsPath), 'UNKNOWN_WORKSPACE')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, join(root, 'missing.txt')), 'NOT_FOUND')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, root), 'NOT_FILE')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, binaryPath), 'BINARY')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, invalidPath), 'NOT_UTF8')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, bigPath), 'TOO_LARGE')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, outsidePath), 'OUTSIDE_WORKSPACE')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, '../outside.txt'), 'BAD_PATH')
  await rejectsWith(readWorkspaceFile(ctx, sessionId, 'relative.txt'), 'BAD_PATH')
  await rejectsWith(writeWorkspaceFile(ctx, { sessionId, filePath: outsidePath, text: 'x', baseVersion: 'x', force: true }), 'OUTSIDE_WORKSPACE')
  await rejectsWith(writeWorkspaceFile(ctx, { sessionId, filePath: jsPath, text: 'x'.repeat(2 * 1024 * 1024 + 1), baseVersion: lf.version }), 'TOO_LARGE')
  assert.equal(await readFile(outsidePath, 'utf8'), 'outside\n')

  // The plugin installs both exact routes as effect-owned resources.
  const routes = []
  const disposers = []
  apply({
    workspaceFiles: ctx.workspaceFiles,
    webServer: { register(route) { routes.push(route); return () => {} } },
    effect(factory, label) { disposers.push([label, factory()]) },
  })
  assert.deepEqual(routes.map(route => [route.kind, route.path, typeof route.handler]), [
    ['exact', '/api/dsh-workspace-explorer/read', 'function'],
    ['exact', '/api/dsh-workspace-explorer/write', 'function'],
  ])
  assert.equal(disposers.length, 2)
  assert.match(disposers[0][0], /read route/)
  assert.match(disposers[1][0], /write route/)

  // Exercise the real route handlers (including their Node request/response boundary).
  async function callRoute(route, { method = 'POST', body, remoteAddress = '127.0.0.1', origin = 'http://127.0.0.1:65222' } = {}) {
    const request = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')])
    request.method = method
    request.socket = { remoteAddress }
    request.headers = { host: '127.0.0.1:65222', 'content-type': 'application/json', ...(origin === undefined ? {} : { origin }) }
    const response = {
      status: undefined, text: '', headers: undefined, headersSent: false, writableEnded: false, destroyed: false,
      writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true },
      end(text) { this.text = text === undefined ? '' : String(text); this.writableEnded = true },
      on() {}, off() {},
    }
    await route.handler(request, response)
    return { status: response.status, headers: response.headers, json: response.text ? JSON.parse(response.text) : undefined }
  }
  const readRoute = routes[0]
  const writeRoute = routes[1]
  const readAnswer = await callRoute(readRoute, { body: { sessionId, filePath: jsPath } })
  assert.equal(readAnswer.status, 200)
  assert.equal(readAnswer.json.ok, true)
  assert.equal(readAnswer.json.text, lf.text)
  const badAdapter = await callRoute(readRoute, { body: { sessionId, filePath: binaryPath } })
  assert.equal(badAdapter.status, 415)
  assert.equal(badAdapter.json.code, 'BINARY')
  assert.equal((await callRoute(readRoute, { body: { sessionId, filePath: jsPath }, remoteAddress: '10.0.0.2' })).status, 403)
  assert.equal((await callRoute(readRoute, { body: { sessionId, filePath: jsPath }, origin: 'https://evil.example' })).status, 403)
  assert.equal((await callRoute(readRoute, { method: 'GET' })).status, 405)
  const writeAnswer = await callRoute(writeRoute, { body: { sessionId, filePath: jsPath, text: 'export const value = 2\n', baseVersion: lf.version } })
  assert.equal(writeAnswer.status, 200)
  assert.equal(writeAnswer.json.ok, true)
  assert.equal(await readFile(jsPath, 'utf8'), 'export const value = 2\n')
  assert.equal((await callRoute(writeRoute, { body: { sessionId, filePath: jsPath, text: 'stale', baseVersion: lf.version } })).json.code, 'CONFLICT')

  console.log('workspace-explorer host selftest: passed')
} finally {
  await rm(root, { recursive: true, force: true })
  await rm(outside, { recursive: true, force: true })
}
