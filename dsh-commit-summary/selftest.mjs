/**
 * Runnable checks for the commit-summary host half, using a fake Cordis context,
 * a fake session log and a fake LLM service. Run with `node selftest.mjs`.
 *
 * The fake context deliberately exposes no `tools` service: the plugin must
 * register a human command only, so the model never receives a tool for it.
 */
import assert from 'node:assert/strict'
import { apply, inject } from './index.js'

/**
 * Build a context stub that records the registered command.
 * @param {object} services - services returned by `ctx.get`.
 * @returns {{ctx: object, definitions: object[]}} the stub and the registrations.
 */
function makeContext(services) {
  const definitions = []
  const ctx = {
    commands: {
      register(definition) {
        definitions.push(definition)
        return () => {}
      },
    },
    effect(create) {
      const disposer = create()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
    get(name) {
      return services[name]
    },
  }
  return { ctx, definitions }
}

/**
 * Build a session stub with one derived history.
 * @param {object[]} messages - derived messages.
 * @returns {{deriveMessages: () => object[]}} the session stub.
 */
function makeSession(messages) {
  return { deriveMessages: () => messages, id: 's-1' }
}

/** One assistant message with text and tool calls. */
function assistant(text, calls) {
  const content = [{ type: 'text', text }]
  for (const [name, args] of calls) {
    content.push({ type: 'tool-call', id: `call-${name}`, name, arguments: JSON.stringify(args) })
  }
  return { role: 'assistant', content }
}

/** One human prompt. */
function prompt(text) {
  return { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }
}

/** An LLM stub that yields the given chunks. */
function makeLlm(chunks) {
  return {
    stream() {
      return (async function* generate() {
        for (const chunk of chunks) yield chunk
      })()
    },
  }
}

/**
 * Run one command invocation against a fresh registration.
 * @param {object} options - row config.
 * @param {object} services - fake services, including `__agent`.
 * @param {string} [rawInput] - text typed after the command name.
 * @returns {Promise<{definition: object, result: object}>} the definition and the command result.
 */
async function runCommand(options, services, rawInput = '') {
  const { ctx, definitions } = makeContext(services)
  apply(ctx, options)
  assert.equal(definitions.length, 1, 'one command is registered')
  const [definition] = definitions
  const controller = new AbortController()
  const result = await definition.handler({
    agent: services.__agent,
    rawInput,
    attachments: [],
    signal: controller.signal,
    commandId: 'command-1',
  })
  return { definition, result }
}

/** Split the command text into subject and note, as the client does. */
function splitResult(text) {
  const [first, ...rest] = String(text).split('\n')
  return { summary: first.trim(), note: rest.join(' ').replace(/^\(/, '').replace(/\)$/, '').trim() }
}

const messages = [
  { role: 'system', content: [{ type: 'text', text: 'system prompt' }] },
  prompt('Создай плагин для описания сессии.'),
  assistant('Готово.', [
    ['read', { path: 'C:\\proj\\src\\a.js' }],
    ['write', { path: 'C:\\proj\\src\\plugin.js' }],
    ['edit', { path: 'C:/proj/src/plugin.js' }],
    ['move', { from: 'C:/proj/old.js', to: 'C:/proj/src/new.js' }],
    ['pwsh', { command: 'node --check index.js' }],
  ]),
  prompt('Сделай строку короче.'),
]

// 0. The host half declares only the human command surface.
assert.deepEqual(inject, ['commands'], 'the host half depends on commands, not tools')

// 1. The command is registered under its manual name and the model wording wins.
{
  const agent = {
    session: makeSession(messages),
    model: { current: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
  }
  const { definition, result } = await runCommand({}, {
    __agent: agent,
    llm: makeLlm([
      { type: 'text-delta', text: '«Добавлен плагин ' },
      { type: 'text-delta', text: 'описания сессии для коммитов.»' },
      { type: 'finish', reason: { kind: 'stop' } },
    ]),
  })
  assert.equal(definition.name, 'commit-summary')
  assert.equal(result.kind, 'success')
  assert.equal(result.text, 'Добавлен плагин описания сессии для коммитов')
}

// 2. Without any LLM service the local fallback still answers in Russian, and the
//    reason stays on its own line so the first line is copy-ready.
{
  const agent = { session: makeSession(messages), model: { current: () => undefined } }
  const { result } = await runCommand({}, { __agent: agent })
  const { summary, note } = splitResult(result.text)
  assert.equal(result.kind, 'success')
  assert.equal(summary, 'src: правки в 2 файлах')
  assert.match(note, /эвристика|Маршрут/u)
}

// 3. A failed stream falls back and reports why.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { result } = await runCommand({}, {
    __agent: agent,
    llm: makeLlm([{ type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'bad key' } } }]),
  })
  assert.equal(result.kind, 'success')
  assert.match(splitResult(result.text).note, /bad key/u)
}

// 4. Long answers are cut at the configured length.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const long = 'Очень длинное описание работы, которое никак не помещается в заголовок коммита и требует обрезки по границе слова'
  const { result } = await runCommand({ maxLength: 40 }, {
    __agent: agent,
    llm: makeLlm([{ type: 'text-delta', text: long }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  const { summary } = splitResult(result.text)
  assert.ok(summary.length <= 40, `summary is ${summary.length} chars`)
  assert.ok(summary.endsWith('…'))
}

// 5. An explicit route from config is used, and an empty log is handled.
{
  const agent = { session: makeSession([]), model: { current: () => undefined } }
  const { result } = await runCommand({ provider: 'p', model: 'm' }, {
    __agent: agent,
    llm: makeLlm([{ type: 'text-delta', text: 'Изменений нет' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  assert.equal(splitResult(result.text).summary, 'Изменений нет')
}

// 6. A missing session is a clear error result, not a crash.
{
  const { result } = await runCommand({}, { __agent: undefined })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /нет активной сессии/u)
}

// 7. A prepared call asks for the least reasoning effort, so a reasoning model
//    cannot spend the whole output budget on thinking.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  let controls
  const llm = {
    async prepareCall(config, signal, configure) {
      controls = configure({ ...config }, { reasoning: { efforts: [{ id: 'minimal' }, { id: 'high' }] } })
      return {
        config: controls,
        stream() {
          return (async function* generate() {
            yield { type: 'text-delta', index: 0, text: 'Починен разбор журнала сессии' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const { result } = await runCommand({}, { __agent: agent, llm })
  assert.equal(controls.reasoningEffort, 'minimal')
  assert.equal(controls.maxTokens, 1024)
  assert.equal(splitResult(result.text).summary, 'Починен разбор журнала сессии')
}

// 8. Adapters that deliver the text only in `block-end` are still understood.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { result } = await runCommand({}, {
    __agent: agent,
    llm: {
      stream() {
        return (async function* generate() {
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Исправлено описание сессии' } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        })()
      },
    },
  })
  assert.equal(splitResult(result.text).summary, 'Исправлено описание сессии')
}

// 9. Ordinary model formatting is stripped: fences, bold, lead-in, quotes, period.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const cases = [
    ['```\n**Добавлен плагин описания сессии**\n```', 'Добавлен плагин описания сессии'],
    ['Вот сообщение коммита: «Добавлен плагин описания сессии».', 'Добавлен плагин описания сессии'],
    ['Here is the commit message:\nОписание коммита: Добавлен плагин описания сессии.', 'Добавлен плагин описания сессии'],
    ['- `Добавлен` плагин описания сессии', 'Добавлен плагин описания сессии'],
  ]
  for (const [raw, expected] of cases) {
    const { result } = await runCommand({}, {
      __agent: agent,
      llm: makeLlm([{ type: 'text-delta', text: raw }, { type: 'finish', reason: { kind: 'stop' } }]),
    })
    assert.equal(splitResult(result.text).summary, expected, `formatting kept for ${JSON.stringify(raw)}`)
  }
}

// 10. A long fallback names the area, not a truncated path list.
{
  const many = []
  for (let index = 0; index < 30; index += 1) {
    many.push({ role: 'assistant', content: [
      { type: 'tool-call', id: `c${index}`, name: 'write', arguments: JSON.stringify({ path: `C:/proj/src/f${index}.js` }) },
    ] })
  }
  const agent = { session: makeSession([prompt('Перепиши модуль.'), ...many]), model: { current: () => undefined } }
  const { result } = await runCommand({}, { __agent: agent })
  assert.equal(splitResult(result.text).summary, 'src: правки в 30 файлах')
}

// 11. Truncation drops a trailing punctuation and a dangling preposition.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { result } = await runCommand({ maxLength: 38 }, {
    __agent: agent,
    llm: makeLlm([
      { type: 'text-delta', text: 'Добавлен плагин описания сессии в проект для' },
      { type: 'finish', reason: { kind: 'stop' } },
    ]),
  })
  const { summary } = splitResult(result.text)
  assert.equal(summary, 'Добавлен плагин описания сессии…')
  assert.ok(summary.length <= 38)
}

// 12. Text typed after the command reaches the model as a focus hint.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  let seen = ''
  const llm = {
    stream(options) {
      seen = JSON.stringify(options)
      return (async function* generate() {
        yield { type: 'text-delta', text: 'Добавлен плагин описания сессии' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
  await runCommand({}, { __agent: agent, llm }, 'обрати внимание на панель')
  assert.match(seen, /обрати внимание на панель/u)
}

// 13. An unreadable session log is an error, not a misleading "no changes".
{
  const session = {
    deriveMessages() {
      throw new Error('log unavailable')
    },
    id: 's-1',
  }
  const agent = { session, model: { current: () => undefined } }
  const { result } = await runCommand({}, { __agent: agent })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /не удалось прочитать журнал сессии/u)
}
console.log('selftest: ok')
