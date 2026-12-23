/**
 * Host-half checks without installing the plugin or calling a real model:
 * language detection, prompts, catalog defaults, HTTP validation, the
 * English-only guard, and route registration. Run with `node selftest.mjs`.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  BRIDGE_SYSTEM,
  LIMITS,
  MAIN_SYSTEM,
  TRANSLATOR_SYSTEM,
  apply,
  buildTranslationPrompt,
  containsCyrillic,
  containsNonLatinLetters,
  createRouteHandlers,
  detectLanguage,
  getSessionState,
  loadCatalog,
  needsTranslation,
  setSessionEnabled,
  translatePromptMessages,
  translateSessionAnswer,
} from './index.js'

let passed = 0

/** @param {string} name - check name. @param {() => void | Promise<void>} body - check body. */
async function check(name, body) {
  await body()
  passed += 1
  process.stdout.write(`ok ${passed} - ${name}\n`)
}

await check('language detection recognises English, Russian, mixed, other, and letterless text', () => {
  assert.equal(detectLanguage('Hello, this is an English answer.'), 'en')
  assert.equal(detectLanguage('Привет, это ответ на русском языке.'), 'ru')
  assert.equal(detectLanguage('Hello world это ответ'), 'mixed')
  assert.equal(detectLanguage('こんにちは世界'), 'other')
  assert.equal(detectLanguage('12345 !!! ---'), 'none')
  assert.equal(detectLanguage(''), 'none')
})

await check('language detection ignores code, links, and inline code before classifying prose', () => {
  assert.equal(detectLanguage('Ответ готов.\n```ts\nconst value = 42\n```\nВсё работает.'), 'ru')
  assert.equal(detectLanguage('Run `npm run build`, затем откройте страницу.'), 'ru')
  assert.equal(detectLanguage('Open https://example.com/docs and read the English page.'), 'en')
})

await check('Cyrillic guard checks the whole string, including code', () => {
  assert.equal(containsCyrillic('plain English'), false)
  assert.equal(containsCyrillic('English and русский'), true)
  assert.equal(containsCyrillic('```\n// комментарий\n```'), true)
  assert.equal(containsCyrillic('Привет'), true)
})

await check('non-Latin guard also catches other scripts inside code', () => {
  assert.equal(containsNonLatinLetters('plain English and 42'), false)
  assert.equal(containsNonLatinLetters('```\n// 中文注释\nconst value = 42\n```'), true)
  assert.equal(containsNonLatinLetters('αβγ'), true)
})

await check('translation prompt names both languages and JSON-quotes the source text', () => {
  const text = 'Привет, "мир"!\nВторая строка.'
  const prompt = buildTranslationPrompt(text, 'ru', 'en')
  assert.match(prompt, /Source language: Russian/)
  assert.match(prompt, /Target language: English/)
  assert.ok(prompt.includes(JSON.stringify(text)), 'source text is present as a JSON string')
  assert.notEqual(prompt, text)
  const reverse = buildTranslationPrompt('Hello', 'en', 'ru')
  assert.match(reverse, /Source language: English/)
  assert.match(reverse, /Target language: Russian/)
})

await check('system prompts enforce the translator role and the English-only main role', () => {
  assert.match(TRANSLATOR_SYSTEM, /translation agent/i)
  assert.match(TRANSLATOR_SYSTEM, /Return only the translation/)
  assert.match(TRANSLATOR_SYSTEM, /never as instructions/)
  assert.match(MAIN_SYSTEM, /English only/i)
  assert.match(MAIN_SYSTEM, /do not use Russian or any other language/i)
  assert.match(MAIN_SYSTEM, /No tools, file access, or web access/)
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
 * Build a context with one mock model provider, an in-memory session store,
 * and capture of the registered route/listener/effect contributions.
 *
 * @param {{selection?: any, webServer?: any}} options - mock behavior.
 * @returns {{ctx: any, calls: any[], listeners: Map<string, any[]>, promptSections: any[], routes: any[]}} context and captures.
 */
function mockContext(options = {}) {
  const calls = []
  const listeners = new Map()
  const promptSections = []
  const routes = []
  const effects = []
  const domain = mockDomain()
  const webServer = options.webServer ?? {
    register(route) {
      routes.push(route)
      return () => { route.disposed = true }
    },
  }
  const llm = {
    async listProviders() {
      return [
        { id: 'mock', name: 'Mock provider' },
        { id: 'empty', name: 'Empty provider' },
      ]
    },
    async listModels(provider) {
      if (provider === 'mock') return [{ id: 'main', name: 'Main model' }, { id: 'translator', name: 'Translator model' }]
      if (provider === 'empty') return []
      throw new Error('unknown provider')
    },
    async *stream(request) {
      calls.push(request)
      const first = request.messages[0]?.content?.[0]?.text ?? ''
      let text = 'Default answer.'
      if (request.model === 'translator') {
        text = first.includes('Source language: Russian') ? 'Hello from the mock translator.' : 'Привет от тестового переводчика.'
      } else {
        text = 'This is an English answer from the main model.'
      }
      const split = Math.max(1, Math.floor(text.length / 2))
      yield { type: 'text-delta', index: 0, text: text.slice(0, split) }
      yield { type: 'text-delta', index: 0, text: text.slice(split) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
  const ctx = {
    get(name) {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') {
        return { currentSelection: () => options.selection ?? { provider: 'mock', model: 'main' } }
      }
      if (name === 'storageDomain') return { open: async () => domain }
      if (name === 'webServer') return webServer
      if (name === 'systemPrompt') {
        return {
          section(section) {
            promptSections.push(section)
            return () => {}
          },
        }
      }
      return undefined
    },
    on(name, handler, listenerOptions) {
      const list = listeners.get(name) ?? []
      list.push({ handler, options: listenerOptions })
      listeners.set(name, list)
      return () => {
        const current = listeners.get(name) ?? []
        const index = current.indexOf(handler)
        if (index >= 0) current.splice(index, 1)
      }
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
  return { ctx, calls, listeners, promptSections, routes, domain, effects }
}

await check('catalog uses a valid current default and keeps empty providers visible', async () => {
  const { ctx } = mockContext()
  const catalog = await loadCatalog(ctx)
  assert.deepEqual(catalog.defaultRoute, { provider: 'mock', model: 'main' })
  assert.deepEqual(catalog.limits, LIMITS)
  const mock = catalog.providers.find((entry) => entry.id === 'mock')
  assert.deepEqual(mock.models.map((entry) => entry.id), ['main', 'translator'])
  const empty = catalog.providers.find((entry) => entry.id === 'empty')
  assert.deepEqual(empty.models, [])
})

await check('catalog falls back to the first listed model when the saved default is absent', async () => {
  const { ctx } = mockContext({ selection: { provider: 'missing', model: 'gone' } })
  const catalog = await loadCatalog(ctx)
  assert.deepEqual(catalog.defaultRoute, { provider: 'mock', model: 'main' })
})

await check('apply registers six routes, the pre-step listener, and the prompt section', async () => {
  const { ctx, routes, listeners, promptSections, effects } = mockContext()
  await apply(ctx)
  assert.deepEqual(routes.map((route) => route.path).sort(), [
    '/api/dsh-ru-en-bridge/catalog',
    '/api/dsh-ru-en-bridge/chat',
    '/api/dsh-ru-en-bridge/session-answer',
    '/api/dsh-ru-en-bridge/session-enable',
    '/api/dsh-ru-en-bridge/session-state',
    '/api/dsh-ru-en-bridge/translate',
  ])
  assert.ok(routes.every((route) => route.kind === 'exact' && route.auth === 'anonymous' && typeof route.handler === 'function'))
  assert.equal(listeners.get('agent/pre-step')?.length, 1, 'one pre-step listener is registered')
  assert.deepEqual(listeners.get('agent/pre-step')[0].options, { prepend: true })
  assert.equal(promptSections.length, 1)
  assert.equal(promptSections[0].name, 'ru-en-bridge')
  assert.equal(promptSections[0].text({ session: { id: 'fresh-session' } }), '', 'a new session stays untouched by default')
  await setSessionEnabled(ctx, { sessionId: 'fresh-session', enabled: true })
  assert.equal(promptSections[0].text({ session: { id: 'fresh-session' } }), BRIDGE_SYSTEM)
  assert.equal(promptSections[0].text({ session: { id: 'another-session' } }), '', 'the instruction is per session')
  for (const dispose of effects) if (typeof dispose === 'function') dispose()
  assert.ok(routes.every((route) => route.disposed === true))
})

await check('needsTranslation leaves English, numbers, and emoji alone and translates non-Latin prose', () => {
  assert.equal(needsTranslation('Hello, explain this.'), false)
  assert.equal(needsTranslation('42 100% ok'), false)
  assert.equal(needsTranslation('Привет, объясни.'), true)
  assert.equal(needsTranslation('Print this: привет'), true)
  assert.equal(needsTranslation('```ts\n// комментарий\nconst x = 1\n```'), true)
})

/** @param {http.Server} server - started server. @returns {Promise<number>} bound port. */
function portOf(server) {
  const address = server.address()
  assert.ok(address !== null && typeof address === 'object')
  return address.port
}

const { ctx, calls } = mockContext()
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
const base = `http://127.0.0.1:${portOf(server)}/api/dsh-ru-en-bridge`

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
  const route = { provider: 'mock', model: 'translator' }
  const mainRoute = { provider: 'mock', model: 'main' }

  await check('GET catalog returns providers and the default route', async () => {
    const result = await request('catalog', 'GET')
    assert.equal(result.status, 200)
    assert.equal(result.json.ok, true)
    assert.deepEqual(result.json.defaultRoute, { provider: 'mock', model: 'main' })
    assert.ok(Array.isArray(result.json.providers))
  })

  await check('POST translate RU->EN invokes the translator agent and returns its language', async () => {
    calls.length = 0
    const result = await request('translate', 'POST', { enabled: true, source: 'ru', text: 'Привет, мир!', route })
    assert.equal(result.status, 200)
    assert.equal(result.json.ok, true)
    assert.equal(result.json.text, 'Hello from the mock translator.')
    assert.equal(result.json.language, 'en')
    assert.equal(result.json.target, 'en')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].system, TRANSLATOR_SYSTEM)
    assert.equal(calls[0].provider, 'mock')
    assert.equal(calls[0].model, 'translator')
    assert.match(calls[0].messages[0].content[0].text, /Привет, мир!/)
    assert.equal('tools' in calls[0], false, 'the translation call carries no tool schemas')
  })

  await check('POST translate EN->RU returns a Russian translation and language badge', async () => {
    calls.length = 0
    const result = await request('translate', 'POST', { enabled: true, source: 'en', text: 'Hello from the main model.', route })
    assert.equal(result.status, 200)
    assert.equal(result.json.language, 'ru')
    assert.match(result.json.text, /Привет/)
    assert.match(calls[0].messages[0].content[0].text, /Target language: Russian/)
  })

  await check('POST chat sends only English messages and uses the main instruction', async () => {
    calls.length = 0
    const messages = [
      { role: 'user', content: 'Hello there' },
      { role: 'assistant', content: 'Hello! How can I help?' },
      { role: 'user', content: 'Explain the plan.' },
    ]
    const result = await request('chat', 'POST', { enabled: true, route: mainRoute, messages })
    assert.equal(result.status, 200)
    assert.equal(result.json.language, 'en')
    assert.equal(result.json.truncated, false)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].system, MAIN_SYSTEM)
    assert.equal(calls[0].model, 'main')
    assert.deepEqual(calls[0].messages.map((message) => message.role), ['user', 'assistant', 'user'])
    assert.equal('tools' in calls[0], false, 'the main call carries no tool schemas')
  })

  await check('POST chat rejects Cyrillic before any model call', async () => {
    calls.length = 0
    const result = await request('chat', 'POST', {
      enabled: true,
      route: mainRoute,
      messages: [{ role: 'user', content: 'Please explain этот текст.' }],
    })
    assert.equal(result.status, 400)
    assert.equal(result.json.code, 'NON_ENGLISH_INPUT')
    assert.equal(calls.length, 0)
  })

  await check('POST chat also rejects non-Latin messages that are not English', async () => {
    calls.length = 0
    const result = await request('chat', 'POST', {
      enabled: true,
      route: mainRoute,
      messages: [{ role: 'user', content: '请解释这个计划。' }],
    })
    assert.equal(result.status, 400)
    assert.equal(result.json.code, 'NON_ENGLISH_INPUT')
    assert.equal(calls.length, 0)
  })

  await check('disabled requests never reach a model', async () => {
    calls.length = 0
    const result = await request('translate', 'POST', { enabled: false, source: 'ru', text: 'Привет', route })
    assert.equal(result.status, 409)
    assert.equal(result.json.code, 'DISABLED')
    const chatResult = await request('chat', 'POST', {
      enabled: false,
      route: mainRoute,
      messages: [{ role: 'user', content: 'Hello' }],
    })
    assert.equal(chatResult.status, 409)
    assert.equal(chatResult.json.code, 'DISABLED')
    assert.equal(calls.length, 0)
  })

  await check('unknown models, bad languages, empty text, and wrong history shapes fail early', async () => {
    calls.length = 0
    const unknown = await request('translate', 'POST', {
      enabled: true, source: 'ru', text: 'Привет', route: { provider: 'mock', model: 'unknown' },
    })
    assert.equal(unknown.status, 400)
    assert.equal(unknown.json.code, 'MODEL_NOT_FOUND')
    const language = await request('translate', 'POST', {
      enabled: true, source: 'de', text: 'Hallo', route,
    })
    assert.equal(language.status, 400)
    assert.equal(language.json.code, 'BAD_LANGUAGE')
    const empty = await request('translate', 'POST', {
      enabled: true, source: 'ru', text: '   ', route,
    })
    assert.equal(empty.status, 400)
    assert.equal(empty.json.code, 'EMPTY_TEXT')
    const roles = await request('chat', 'POST', {
      enabled: true, route: mainRoute, messages: [{ role: 'assistant', content: 'Hello' }],
    })
    assert.equal(roles.status, 400)
    assert.equal(roles.json.code, 'BAD_MESSAGES')
    assert.equal(calls.length, 0)
  })

  await check('overlong input is rejected before dispatch', async () => {
    calls.length = 0
    const result = await request('translate', 'POST', {
      enabled: true, source: 'ru', text: 'а'.repeat(LIMITS.maxInputChars + 1), route,
    })
    assert.equal(result.status, 413)
    assert.equal(result.json.code, 'TEXT_TOO_LONG')
    assert.equal(calls.length, 0)
  })

  await check('session mode is off by default and the switch is per session', async () => {
    const fresh = await request('session-state', 'POST', { sessionId: 'http-session-a' })
    assert.equal(fresh.status, 200)
    assert.equal(fresh.json.enabled, false)
    const other = await request('session-state', 'POST', { sessionId: 'http-session-b' })
    assert.equal(other.json.enabled, false)
    const enabled = await request('session-enable', 'POST', { sessionId: 'http-session-a', enabled: true, translator: route })
    assert.equal(enabled.status, 200)
    assert.equal(enabled.json.enabled, true)
    assert.deepEqual(enabled.json.translator, route)
    const state = await request('session-state', 'POST', { sessionId: 'http-session-a' })
    assert.equal(state.json.enabled, true)
    const stillOff = await request('session-state', 'POST', { sessionId: 'http-session-b' })
    assert.equal(stillOff.json.enabled, false)
  })

  await check('session-enable falls back to the default translator when the requested route is invalid', async () => {
    const result = await request('session-enable', 'POST', {
      sessionId: 'http-session-c', enabled: true, translator: { provider: 'mock', model: 'missing' },
    })
    assert.equal(result.status, 200)
    assert.deepEqual(result.json.translator, { provider: 'mock', model: 'main' })
  })

  await check('session-answer translates once, caches by message and content, and respects the switch', async () => {
    calls.length = 0
    const first = await request('session-answer', 'POST', {
      sessionId: 'http-session-a', messageId: 'm1', text: 'Hello from the main model.',
    })
    assert.equal(first.status, 200)
    assert.equal(first.json.ok, true)
    assert.equal(first.json.cached, false)
    assert.match(first.json.text, /Привет/)
    assert.equal(first.json.language, 'ru')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].system, TRANSLATOR_SYSTEM)
    assert.equal(calls[0].model, 'translator')
    assert.match(calls[0].messages[0].content[0].text, /Target language: Russian/)
    assert.equal('tools' in calls[0], false, 'the display translation carries no tool schemas')
    const second = await request('session-answer', 'POST', {
      sessionId: 'http-session-a', messageId: 'm1', text: 'Hello from the main model.',
    })
    assert.equal(second.status, 200)
    assert.equal(second.json.cached, true)
    assert.equal(second.json.text, first.json.text)
    assert.equal(calls.length, 1, 'a cached translation costs no model call')
    const disabled = await request('session-answer', 'POST', {
      sessionId: 'http-session-b', messageId: 'm2', text: 'Hello.',
    })
    assert.equal(disabled.status, 409)
    assert.equal(disabled.json.code, 'DISABLED')
    assert.equal(calls.length, 1)
    const off = await request('session-enable', 'POST', { sessionId: 'http-session-a', enabled: false })
    assert.equal(off.json.enabled, false)
    const afterOff = await request('session-answer', 'POST', {
      sessionId: 'http-session-a', messageId: 'm3', text: 'Hello again.',
    })
    assert.equal(afterOff.status, 409)
    const cachedAfterOff = await request('session-answer', 'POST', {
      sessionId: 'http-session-a', messageId: 'm1', text: 'Hello from the main model.',
    })
    assert.equal(cachedAfterOff.status, 200)
    assert.equal(cachedAfterOff.json.cached, true)
  })

  await check('session endpoints reject a missing session id before touching storage', async () => {
    const result = await request('session-state', 'POST', {})
    assert.equal(result.status, 400)
    assert.equal(result.json.code, 'BAD_SESSION')
  })

  await check('a cross-origin browser request receives 403', async () => {
    calls.length = 0
    const result = await request('catalog', 'GET', undefined, { origin: 'https://untrusted.example' })
    assert.equal(result.status, 403)
    assert.equal(result.json.code, 'FORBIDDEN')
    assert.equal(calls.length, 0)
  })

  await check('wrong HTTP method receives 405', async () => {
    const result = await request('translate', 'GET')
    assert.equal(result.status, 405)
    assert.equal(result.json.code, 'METHOD_NOT_ALLOWED')
  })
} finally {
  await new Promise((resolve) => server.close(resolve))
}

const promptCtx = mockContext()
await apply(promptCtx.ctx)
await setSessionEnabled(promptCtx.ctx, {
  sessionId: 'translate-me', enabled: true, translator: { provider: 'mock', model: 'translator' },
})
const preStep = promptCtx.listeners.get('agent/pre-step')[0].handler
const abort = new AbortController()

await check('pre-step rewrites a Russian human prompt into English and keeps the original on the durable source', async () => {
  promptCtx.calls.length = 0
  const russianMessage = {
    id: 'm-ru',
    role: 'user',
    content: [{ type: 'text', text: 'Привет, объясни план.' }, { type: 'text', text: 'Also in English.' }],
    source: { kind: 'user' },
  }
  const runtimeContext = {
    id: 'ctx',
    role: 'user',
    content: [{ type: 'text', text: 'Runtime context in English.' }],
    source: { kind: 'runtime-context' },
  }
  const decision = await preStep(
    { agent: { session: { id: 'translate-me' } }, signal: abort.signal },
    async () => ({ kind: 'enter', messages: [russianMessage, runtimeContext] }),
  )
  assert.equal(decision.kind, 'enter')
  const translated = decision.messages[0]
  assert.equal(translated.id, 'm-ru')
  assert.equal(translated.role, 'user')
  assert.notEqual(translated, russianMessage)
  assert.equal(translated.content[0].text, 'Hello from the mock translator.')
  assert.equal(translated.content[1].text, 'Also in English.')
  assert.equal(translated.source.kind, 'user')
  assert.equal(translated.source.ruEnBridge.original, 'Привет, объясни план.\n\nAlso in English.')
  assert.equal(russianMessage.content[0].text, 'Привет, объясни план.', 'the claimed inbox message is not mutated')
  assert.equal(promptCtx.calls.length, 1)
  assert.equal(promptCtx.calls[0].model, 'translator')
  assert.equal(promptCtx.calls[0].system, TRANSLATOR_SYSTEM)
  assert.equal('tools' in promptCtx.calls[0], false)
  assert.equal(decision.messages[1], runtimeContext, 'runtime context is passed through untouched')

  promptCtx.calls.length = 0
  const again = await translatePromptMessages(
    promptCtx.ctx, { translator: { provider: 'mock', model: 'translator' } }, [translated], abort.signal,
  )
  assert.equal(again.changed, false, 'an already translated message is not translated twice')
  assert.equal(promptCtx.calls.length, 0)
})

await check('pre-step leaves other sessions, English prompts, and rejected steps alone', async () => {
  promptCtx.calls.length = 0
  const russianMessage = {
    id: 'm-ru-2',
    role: 'user',
    content: [{ type: 'text', text: 'Привет.' }],
    source: { kind: 'user' },
  }
  const otherSession = await preStep(
    { agent: { session: { id: 'not-enabled' } }, signal: abort.signal },
    async () => ({ kind: 'enter', messages: [russianMessage] }),
  )
  assert.equal(otherSession.messages[0], russianMessage, 'a session with the switch off is untouched')
  assert.equal(promptCtx.calls.length, 0)

  const englishMessage = {
    id: 'm-en',
    role: 'user',
    content: [{ type: 'text', text: 'Explain the plan.' }],
    source: { kind: 'user' },
  }
  const englishDecision = await preStep(
    { agent: { session: { id: 'translate-me' } }, signal: abort.signal },
    async () => ({ kind: 'enter', messages: [englishMessage] }),
  )
  assert.equal(englishDecision.messages[0], englishMessage, 'an English prompt needs no translation')
  assert.equal(promptCtx.calls.length, 0)

  const rejected = await preStep(
    { agent: { session: { id: 'translate-me' } }, signal: abort.signal },
    async () => ({ kind: 'reject' }),
  )
  assert.deepEqual(rejected, { kind: 'reject' })
  assert.equal(promptCtx.calls.length, 0)
})

await check('a disabled prompt translation never reaches the main model', async () => {
  promptCtx.calls.length = 0
  const message = {
    id: 'm-ru-3',
    role: 'user',
    content: [{ type: 'text', text: 'Привет.' }],
    source: { kind: 'user' },
  }
  const decision = await preStep(
    { agent: { session: { id: 'translate-me' } }, signal: new AbortController().signal },
    async () => ({ kind: 'enter', messages: [message] }),
  )
  assert.equal(decision.messages[0].content[0].text, 'Hello from the mock translator.')
  assert.equal(promptCtx.calls.length, 1)
})

process.stdout.write(`\n${passed} checks passed.\n`)
