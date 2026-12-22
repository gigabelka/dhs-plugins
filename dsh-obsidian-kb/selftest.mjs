/**
 * Self-test of the Host half on a throw-away vault.
 * Run with: node selftest.mjs
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { apply, buildIndex, queryTerms, readIndexedNote, searchIndex } from './index.js'

const base = mkdtempSync(join(tmpdir(), 'dsh-obsidian-kb-test-'))
const root = join(base, 'vault')

function note(path, text) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text, 'utf8')
  return file
}

try {
  note('CSharp/basics/classes.md', [
    '---',
    'title: "Классы и объекты"',
    '---',
    '# Классы и объекты',
    '',
    'Класс описывает состояние и поведение объекта. Конструктор создаёт экземпляр класса.',
    '',
    '## Наследование',
    'Наследование позволяет производному классу повторно использовать базовый класс.',
  ].join('\n'))
  note('CSharp/basics/polymorphism.md', [
    '---',
    'title: "Полиморфизм"',
    '---',
    '# Полиморфизм',
    '',
    'Полиморфизм в C# достигается через виртуальные методы и переопределение.',
  ].join('\n'))
  note('Telegram/methods/send-message.md', [
    '---',
    'title: "sendMessage"',
    '---',
    '# sendMessage',
    '',
    'Метод sendMessage отправляет текстовое сообщение в чат Telegram.',
  ].join('\n'))
  note('secret.md', '# Секрет\n\nНе должен попасть в индекс как источник.')

  const index = buildIndex(root)
  assert.equal(index.ok, true)
  assert.deepEqual(index.sources.map(source => source.label), ['CSharp', 'Telegram'])
  assert.equal(index.docs.length, 3, 'files outside source folders must not be indexed')
  assert.ok(index.sources.every(source => source.id.startsWith('vault:')))

  assert.ok(queryTerms('Что такое C#?').includes('c#'), 'C# stays a searchable term')
  assert.ok(queryTerms('Что такое полиморфизм?').includes('полиморфизм'))
  assert.ok(queryTerms('.NET async/await').includes('.net'))
  assert.ok(queryTerms('что такое').length === 0, 'stop words alone produce no terms')

  const csharp = index.sources.find(source => source.label === 'CSharp')
  const telegram = index.sources.find(source => source.label === 'Telegram')

  const hits = searchIndex(index, 'полиморфизм', 5)
  assert.equal(hits[0].title, 'Полиморфизм')
  assert.equal(hits[0].source, 'CSharp')
  assert.ok(hits[0].snippet.includes('Полиморфизм'))
  assert.equal(hits[0].path, 'CSharp/basics/polymorphism.md')

  const filtered = searchIndex(index, 'отправляет сообщение', 5, new Set([csharp.id]))
  assert.equal(filtered.length, 0, 'a Telegram-only phrase must not be found inside CSharp')
  const filteredTg = searchIndex(index, 'отправляет сообщение', 5, new Set([telegram.id]))
  assert.equal(filteredTg[0].title, 'sendMessage')
  assert.equal(searchIndex(index, 'c#', 5, new Set([telegram.id])).length, 0)
  assert.ok(searchIndex(index, 'c#', 5).length >= 1)

  assert.equal(readIndexedNote(index, 'CSharp/basics/polymorphism.md', 1, 2).text.split('\n').length, 2)
  const window = readIndexedNote(index, 'CSharp\\basics\\classes.md', 2, 2)
  assert.equal(window.from, 2)
  assert.equal(window.to, 3)
  assert.ok(window.text.startsWith('2: '))
  assert.equal(readIndexedNote(index, '../secret.md', 1, 5), null)
  assert.equal(readIndexedNote(index, 'secret.md', 1, 5), null)
  assert.equal(readIndexedNote(index, 'CSharp/basics/nope.md', 1, 5), null)

  const tools = new Map()
  const routes = new Map()
  const ctx = {
    effect(fn) {
      const disposer = fn()
      return typeof disposer === 'function' ? disposer : () => {}
    },
    tools: {
      register(tool) {
        assert.equal(tools.has(tool.name), false)
        tools.set(tool.name, tool)
        return () => tools.delete(tool.name)
      },
    },
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
  }
  const stateFile = join(base, 'state', 'selections.json')
  apply(ctx, { vaultRoot: root, stateFile, refreshMs: 60000, maxResults: 4 })
  assert.deepEqual([...tools.keys()].sort(), ['kb_read', 'kb_search'])
  assert.equal(routes.size, 2)

  const searchTool = tools.get('kb_search')
  const readTool = tools.get('kb_read')
  const exec = sessionId => ({ agent: { id: sessionId } })

  const searchRoute = routes.get('/api/dsh-obsidian-kb/state')
  const selectRoute = routes.get('/api/dsh-obsidian-kb/select')
  assert.ok(searchRoute && selectRoute)

  const initial = await call(searchRoute, { sessionId: 'session-a' })
  assert.equal(initial.status, 200)
  assert.equal(initial.body.selection, 'off', 'a session without an explicit picker choice starts off')
  assert.equal(initial.body.explicit, false)
  assert.deepEqual(initial.body.sources.map(source => source.label), ['CSharp', 'Telegram'])
  assert.equal(
    (await searchTool.execute({ query: 'полиморфизм' }, exec('session-a'))).status, 'disabled',
    'an implicit session must not search before the picker makes a choice',
  )
  // The interactive picker's first mount makes "all sources" explicit.
  await call(selectRoute, { sessionId: 'session-a', selection: 'all' })

  const all = await searchTool.execute({ query: 'полиморфизм' }, exec('session-a'))
  assert.equal(all.status, 'ok')
  assert.equal(all.hits[0].title, 'Полиморфизм')
  assert.equal(all.kind, 'search')
  const rendered = searchTool.output.render({ query: 'полиморфизм' }, all)[0].text
  assert.ok(rendered.includes('Полиморфизм'))
  assert.ok(rendered.includes('CSharp'))
  const meta = searchTool.output.presentationMeta({ query: 'полиморфизм' }, all)
  assert.equal(meta.kb.status, 'ok')
  assert.equal(meta.kb.hits[0].path, 'CSharp/basics/polymorphism.md')

  function call(route, body) {
    return new Promise((resolve, reject) => {
      const request = new EventEmitter()
      request.socket = { remoteAddress: '127.0.0.1' }
      request.method = 'POST'
      request.headers = { host: '127.0.0.1:49905', origin: 'http://127.0.0.1:49905', 'sec-fetch-site': 'same-origin' }
      request.destroy = () => {}
      const response = {
        headersSent: false, writableEnded: false, destroyed: false,
        writeHead(status) { this.status = status; this.headersSent = true },
        end(text) {
          this.writableEnded = true
          try { resolve({ status: this.status, body: JSON.parse(text) }) } catch (error) { reject(error) }
        },
      }
      response.setHeader = () => {}
      route.handler(request, response).catch(reject)
      process.nextTick(() => {
        request.emit('data', Buffer.from(JSON.stringify(body)))
        request.emit('end')
      })
    })
  }

  const selected = await call(selectRoute, { sessionId: 'session-a', selection: csharp.id })
  assert.equal(selected.status, 200)
  assert.equal(selected.body.selection, csharp.id)
  assert.equal(selected.body.explicit, true)

  const onlyCsharp = await searchTool.execute({ query: 'отправляет сообщение' }, exec('session-a'))
  assert.equal(onlyCsharp.status, 'empty')
  const stillCsharp = await searchTool.execute({ query: 'полиморфизм' }, exec('session-a'))
  assert.equal(stillCsharp.status, 'ok')

  const refused = await readTool.execute({ path: 'Telegram/methods/send-message.md' }, exec('session-a'))
  assert.equal(refused.status, 'not-selected')
  const traversal = await readTool.execute({ path: '../../secret.md' }, exec('session-a'))
  assert.equal(traversal.status, 'not-found')
  const read = await readTool.execute({ path: 'CSharp/basics/classes.md', limit: 4 }, exec('session-a'))
  assert.equal(read.status, 'ok')
  assert.ok(read.text.includes('Классы и объекты'))
  assert.equal(read.from, 1)
  assert.equal(read.to, 4)
  assert.ok(readTool.output.render({ path: read.path }, read)[0].text.includes('Документ из базы знаний'))
  assert.equal(readTool.output.presentationMeta({ path: read.path }, read).kb.title, 'Классы и объекты')

  const unselectedSession = await searchTool.execute({ query: 'отправляет сообщение' }, exec('session-b'))
  assert.equal(unselectedSession.status, 'disabled', 'another session does not inherit or widen session-a choice')
  await call(selectRoute, { sessionId: 'session-b', selection: 'all' })
  const otherSession = await searchTool.execute({ query: 'отправляет сообщение' }, exec('session-b'))
  assert.equal(otherSession.status, 'ok', 'another session may make its own explicit choice')

  await call(selectRoute, { sessionId: 'session-a', selection: 'off' })
  const disabled = await searchTool.execute({ query: 'полиморфизм' }, exec('session-a'))
  assert.equal(disabled.status, 'disabled')
  assert.equal((await readTool.execute({ path: 'CSharp/basics/classes.md' }, exec('session-a'))).status, 'disabled')
  assert.ok(searchTool.output.render({ query: 'полиморфизм' }, disabled)[0].text.includes('отключена'))
  assert.equal(searchTool.output.presentationMeta({ query: 'полиморфизм' }, disabled).kb.status, 'disabled')

  const badSource = await call(selectRoute, { sessionId: 'session-a', selection: 'vault:nope' })
  assert.equal(badSource.status, 400)
  const badSession = await call(searchRoute, { sessionId: '../etc' })
  assert.equal(badSession.status, 400)
  const foreign = await call(searchRoute, { sessionId: 'session-a' })
  assert.equal(foreign.status, 200)

  // A fresh Host instance with the same state file must restore the session choice.
  const restartedRoutes = new Map()
  const ctx2 = {
    effect(fn) { return fn() },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
    webServer: { register(route) { restartedRoutes.set(route.path, route); return () => {} } },
  }
  apply(ctx2, { vaultRoot: root, stateFile, refreshMs: 60000 })
  const restored = await call(restartedRoutes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-a' })
  assert.equal(restored.body.selection, 'off')
  assert.equal(restored.body.explicit, true)
  // A new session does not inherit another session's choice.
  const fresh = await call(restartedRoutes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-c' })
  assert.equal(fresh.body.selection, 'off')
  assert.equal(fresh.body.explicit, false)

  // A stored source whose folder disappeared must not widen to all sources.
  const ghostStateFile = join(base, 'state', 'ghost.json')
  writeFileSync(ghostStateFile, JSON.stringify({ version: 1, selections: { 'session-ghost': 'vault:Ghost' } }), 'utf8')
  const ghostTools = new Map()
  const ghostRoutes = new Map()
  const ghostCtx = {
    effect(fn) { return fn() },
    tools: { register(tool) { ghostTools.set(tool.name, tool); return () => {} } },
    webServer: { register(route) { ghostRoutes.set(route.path, route); return () => {} } },
  }
  apply(ghostCtx, { vaultRoot: root, stateFile: ghostStateFile, refreshMs: 60000 })
  const ghostState = await call(ghostRoutes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-ghost' })
  assert.equal(ghostState.body.selection, 'vault:Ghost')
  const ghostResult = await ghostTools.get('kb_search').execute({ query: 'полиморфизм' }, exec('session-ghost'))
  assert.equal(ghostResult.status, 'unavailable')
  assert.ok(ghostResult.message.includes('vault:Ghost'))
  assert.equal(ghostResult.hits.length, 0)

  // A missing root is reported gracefully rather than throwing.
  const missing = buildIndex(join(base, 'does-not-exist'))
  assert.equal(missing.ok, false)
  assert.equal(searchIndex(missing, 'anything', 5).length, 0)

  console.log('ok — obsidian-kb host selftest passed')
} finally {
  rmSync(base, { recursive: true, force: true })
}
