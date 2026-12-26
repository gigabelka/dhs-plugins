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

const catalog = {
  providers: [
    { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }] },
    { id: 'other', name: 'Other', models: [{ id: 'other-model', name: 'Other Model' }] },
  ],
}

function fakeLlm(providers = catalog.providers) {
  return {
    async listProviders() {
      return providers.map(provider => ({ id: provider.id, name: provider.name }))
    },
    async listModels(provider) {
      const found = providers.find(item => item.id === provider)
      if (found === undefined) throw new Error('unknown provider')
      return found.models
    },
  }
}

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

  const stateFile = join(base, 'state', 'selections.json')
  const makeExec = sessionId => ({ agent: { id: sessionId }, signal: new AbortController().signal })

  function makeRuntime(options = {}) {
    const tools = new Map()
    const routes = new Map()
    let createdHandler = null
    let lastActivation = null
    let replyFactory = options.replyFactory ?? (hit => ({
      status: 'found',
      answer: 'Полиморфизм в C# достигается через виртуальные методы.',
      citations: [{
        source: hit.source, note: hit.title, path: hit.path,
        quote: 'Полиморфизм в C# достигается через виртуальные методы и переопределение.',
      }],
    }))
    const probe = {}
    const llm = options.llm ?? fakeLlm()
    const childQuery = options.childQuery ?? 'полиморфизм'
    const childPath = options.childPath ?? 'CSharp/basics/polymorphism.md'
    const subagents = {
      getProvider(name) { return name === 'spawn' ? { name } : undefined },
      async startActivation(spec) {
        lastActivation = spec
        const childTools = new Map()
        const restrictions = []
        const childAgent = {
          id: spec.childId,
          ctx: {
            tools: {
              register(tool) {
                childTools.set(tool.name, tool)
                return () => childTools.delete(tool.name)
              },
              restrict(filter) {
                restrictions.push(filter)
                return () => {}
              },
            },
          },
        }
        if (typeof createdHandler === 'function') createdHandler({ agent: childAgent })
        probe.tools = [...childTools.keys()].sort()
        probe.restrictions = restrictions
        probe.prompt = Array.isArray(spec.prompt) && spec.prompt[0] ? String(spec.prompt[0].text ?? '') : ''
        const search = childTools.get('kb_search')
        const read = childTools.get('kb_read')
        let searchResult = null
        let readResult = null
        if (search !== undefined) {
          searchResult = await search.execute({ query: childQuery }, { agent: childAgent, signal: spec.signal })
        }
        if (read !== undefined) {
          readResult = await read.execute({ path: childPath }, { agent: childAgent, signal: spec.signal })
        }
        probe.search = searchResult
        probe.read = readResult
        let reply
        if (options.unstructured === true) {
          reply = 'Простой ответ субагента без JSON.'
        } else if (options.emptyReply === true || searchResult === null || searchResult.status !== 'ok') {
          reply = JSON.stringify({ status: 'empty', answer: 'В выбранных базах материала нет.', citations: [] })
        } else {
          reply = JSON.stringify(replyFactory(searchResult.hits[0]))
        }
        return {
          childId: spec.childId,
          name: 'agent-1',
          messageId: 'message-1',
          result: Promise.resolve({ output: [{ type: 'text', text: reply }], stopReason: 'completed' }),
          dispose: async () => { probe.disposed = true },
        }
      },
    }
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
      on(event, handler) {
        if (event === 'agent/created') createdHandler = handler
        return () => { if (createdHandler === handler) createdHandler = null }
      },
      get(name) {
        if (name === 'llm') return llm
        if (name === 'subagents') return subagents
        return undefined
      },
    }
    apply(ctx, { vaultRoot: root, stateFile: options.stateFile ?? stateFile, refreshMs: 60000, maxResults: 4 })
    return {
      ctx, tools, routes, probe, llm,
      get lastActivation() { return lastActivation },
      setReplyFactory(factory) { replyFactory = factory },
    }
  }

  const runtime = makeRuntime()
  assert.deepEqual([...runtime.tools.keys()], ['kb_ask'], 'the main session sees only kb_ask')
  assert.equal(runtime.routes.size, 4)

  const askTool = runtime.tools.get('kb_ask')
  const stateRoute = runtime.routes.get('/api/dsh-obsidian-kb/state')
  const selectRoute = runtime.routes.get('/api/dsh-obsidian-kb/select')
  const modelRoute = runtime.routes.get('/api/dsh-obsidian-kb/model')
  const modelSelectRoute = runtime.routes.get('/api/dsh-obsidian-kb/model/select')
  assert.ok(stateRoute && selectRoute && modelRoute && modelSelectRoute)

  const initial = await call(stateRoute, { sessionId: 'session-a' })
  assert.equal(initial.status, 200)
  assert.deepEqual(initial.body.selection, [], 'a session without an explicit choice starts off')
  assert.equal(initial.body.explicit, false)
  assert.deepEqual(initial.body.sources.map(source => source.label), ['CSharp', 'Telegram'])

  const disabledAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(disabledAsk.status, 'disabled')
  assert.equal(runtime.lastActivation, null, 'a disabled base must not start a subagent')

  const allRemoved = await call(selectRoute, { sessionId: 'session-a', selection: 'all' })
  assert.equal(allRemoved.status, 400, 'the All-sources option is no longer accepted')

  const selected = await call(selectRoute, { sessionId: 'session-a', selection: [csharp.id, telegram.id] })
  assert.equal(selected.status, 200)
  assert.deepEqual(selected.body.selection, [csharp.id, telegram.id])
  assert.equal(selected.body.explicit, true)
  assert.deepEqual(selected.body.missing, [])

  const firstAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(firstAsk.kind, 'ask')
  assert.equal(firstAsk.status, 'ok')
  assert.ok(firstAsk.answer.includes('Полиморфизм'))
  assert.equal(firstAsk.citations.length, 1)
  assert.equal(firstAsk.citations[0].path, 'CSharp/basics/polymorphism.md')
  assert.deepEqual(firstAsk.sources, ['CSharp', 'Telegram'])
  assert.deepEqual(runtime.probe.tools, ['kb_read', 'kb_search'], 'the KB child sees only the direct tools')
  assert.deepEqual(runtime.probe.restrictions, [{ allow: ['kb_ask'], deny: ['kb_ask'] }])
  assert.ok(runtime.probe.prompt.includes('Что такое полиморфизм?'))
  assert.ok(runtime.probe.prompt.includes('CSharp'))
  assert.ok(runtime.probe.prompt.includes('Telegram'))
  assert.equal(runtime.probe.search.status, 'ok')
  assert.equal(runtime.probe.read.status, 'ok')
  assert.equal(runtime.probe.disposed, true)
  assert.equal(runtime.lastActivation.provider, 'spawn')
  assert.equal(runtime.lastActivation.delivery, 'caller')
  assert.equal(runtime.lastActivation.parent.id, 'session-a')
  assert.equal(Object.prototype.hasOwnProperty.call(runtime.lastActivation, 'agentOptions'), false,
    'without an override the subagent inherits the main session model')
  assert.deepEqual([...runtime.tools.keys()], ['kb_ask'], 'direct tools never leak into the main tool scope')

  const rendered = askTool.output.render({ question: 'Что такое полиморфизм?' }, firstAsk)[0].text
  assert.ok(rendered.includes('Ответ KB-субагента'))
  assert.ok(rendered.includes('CSharp/basics/polymorphism.md'))
  const meta = askTool.output.presentationMeta({ question: 'Что такое полиморфизм?' }, firstAsk)
  assert.equal(meta.kb.kind, 'ask')
  assert.equal(meta.kb.status, 'ok')
  assert.equal(meta.kb.citations[0].note, 'Полиморфизм')

  const modelInitial = await call(modelRoute, {})
  assert.equal(modelInitial.status, 200)
  assert.equal(modelInitial.body.selection, null)
  assert.equal(modelInitial.body.inherited, true)
  assert.ok(modelInitial.body.providers.some(provider => provider.id === 'deepseek'))
  assert.deepEqual(modelInitial.body.providers[0].models.map(model => model.id), ['deepseek-chat', 'deepseek-reasoner'])

  const modelChosen = await call(modelSelectRoute, { selection: { provider: 'deepseek', model: 'deepseek-reasoner' } })
  assert.equal(modelChosen.status, 200)
  assert.deepEqual(modelChosen.body.selection, { provider: 'deepseek', model: 'deepseek-reasoner' })
  assert.equal(modelChosen.body.inherited, false)

  const badModel = await call(modelSelectRoute, { selection: { provider: 'deepseek', model: 'missing-model' } })
  assert.equal(badModel.status, 400)

  const routedAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(routedAsk.status, 'ok')
  assert.deepEqual(runtime.lastActivation.agentOptions, { provider: 'deepseek', model: 'deepseek-reasoner' })

  const resetModel = await call(modelSelectRoute, { selection: null })
  assert.equal(resetModel.status, 200)
  assert.equal(resetModel.body.selection, null)
  const inheritedAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(inheritedAsk.status, 'ok')
  assert.equal(Object.prototype.hasOwnProperty.call(runtime.lastActivation, 'agentOptions'), false)

  // A stale override falls back to inheritance with a warning.
  await call(modelSelectRoute, { selection: { provider: 'deepseek', model: 'deepseek-reasoner' } })
  const staleRuntime = makeRuntime({
    llm: fakeLlm([{ id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }] }]),
  })
  const staleModel = await call(staleRuntime.routes.get('/api/dsh-obsidian-kb/model'), {})
  assert.equal(staleModel.body.selection, null)
  assert.equal(staleModel.body.inherited, true)
  assert.ok(staleModel.body.warning.includes('deepseek-reasoner'))

  // A snapshot of the selected bases is what the subagent sees.
  await call(selectRoute, { sessionId: 'session-a', selection: [telegram.id] })
  const telegramOnly = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(telegramOnly.status, 'empty')
  assert.equal(runtime.probe.search.status, 'empty')
  assert.equal(runtime.probe.read.status, 'not-selected', 'CSharp is outside the Telegram-only snapshot')

  await call(selectRoute, { sessionId: 'session-a', selection: [csharp.id] })
  const csharpOnly = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(csharpOnly.status, 'ok')
  assert.equal(runtime.probe.read.status, 'ok')
  assert.equal(runtime.probe.search.status, 'ok')

  // A citation outside the selected bases or outside the index is dropped.
  runtime.setReplyFactory(hit => ({
    status: 'found',
    answer: 'Краткий ответ.',
    citations: [
      { source: 'Секрет', note: 'Секрет', path: 'secret.md', quote: 'Не должен попасть.' },
      { source: hit.source, note: hit.title, path: hit.path, quote: 'Полиморфизм в C# достигается через виртуальные методы.' },
      { source: 'Fake', note: 'Fake', path: 'CSharp/nope.md', quote: 'Нет такой заметки.' },
    ],
  }))
  const filteredAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(filteredAsk.status, 'ok')
  assert.equal(filteredAsk.citations.length, 1)
  assert.equal(filteredAsk.citations[0].path, 'CSharp/basics/polymorphism.md')
  assert.ok(filteredAsk.warning.includes('Отброшено'))

  const badQuestion = await askTool.execute({ question: '   ' }, makeExec('session-a'))
  assert.equal(badQuestion.status, 'invalid-question')

  const otherSession = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-b'))
  assert.equal(otherSession.status, 'disabled', 'another session does not inherit session-a selection')
  await call(selectRoute, { sessionId: 'session-b', selection: [csharp.id] })
  const otherAsk = await askTool.execute({ question: 'Что такое полиморфизм?' }, makeExec('session-b'))
  assert.equal(otherAsk.status, 'ok', 'another session may make its own choice')

  // Persistence across a fresh Host instance.
  await call(selectRoute, { sessionId: 'session-a', selection: [csharp.id, telegram.id] })
  await call(modelSelectRoute, { selection: { provider: 'deepseek', model: 'deepseek-reasoner' } })
  const restarted = makeRuntime()
  const restoredState = await call(restarted.routes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-a' })
  assert.deepEqual(restoredState.body.selection, [csharp.id, telegram.id])
  const restoredModel = await call(restarted.routes.get('/api/dsh-obsidian-kb/model'), {})
  assert.deepEqual(restoredModel.body.selection, { provider: 'deepseek', model: 'deepseek-reasoner' })
  const restoredAsk = await restarted.tools.get('kb_ask').execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(restoredAsk.status, 'ok')
  assert.deepEqual(restarted.lastActivation.agentOptions, { provider: 'deepseek', model: 'deepseek-reasoner' })

  // Version-1 state migrates without losing the meaning of old choices.
  const legacyFile = join(base, 'state', 'legacy.json')
  mkdirSync(dirname(legacyFile), { recursive: true })
  writeFileSync(legacyFile, JSON.stringify({
    version: 1,
    selections: { 'session-a': 'all', 'session-b': csharp.id, 'session-c': 'off' },
  }), 'utf8')
  const legacy = makeRuntime({ stateFile: legacyFile })
  const legacyAll = await call(legacy.routes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-a' })
  assert.deepEqual(legacyAll.body.selection, [csharp.id, telegram.id])
  const legacyOne = await call(legacy.routes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-b' })
  assert.deepEqual(legacyOne.body.selection, [csharp.id])
  const legacyOff = await call(legacy.routes.get('/api/dsh-obsidian-kb/state'), { sessionId: 'session-c' })
  assert.deepEqual(legacyOff.body.selection, [])

  // A vanished selected base is reported rather than silently widened.
  const missingFile = join(base, 'state', 'missing.json')
  writeFileSync(missingFile, JSON.stringify({
    version: 2, selections: { 'session-a': [csharp.id, 'vault:gone'] }, model: null,
  }), 'utf8')
  const missingRuntime = makeRuntime({ stateFile: missingFile })
  const missingAsk = await missingRuntime.tools.get('kb_ask').execute({ question: 'Что такое полиморфизм?' }, makeExec('session-a'))
  assert.equal(missingAsk.status, 'unavailable')
  assert.ok(missingAsk.message.includes('vault:gone'))
  assert.equal(missingRuntime.lastActivation, null)

  const badSession = await call(stateRoute, { sessionId: '../etc' })
  assert.equal(badSession.status, 400)

  console.log('obsidian-kb host selftest: ok')
} finally {
  rmSync(base, { recursive: true, force: true })
}
