/**
 * Runnable checks for the commit-summary host half, using a fake Cordis context,
 * a fake session log and a fake LLM service. Run with `node selftest.mjs`.
 */
import assert from 'node:assert/strict'
import { apply } from './index.js'

/**
 * Build a context stub that records the registered tool.
 * @param {object} services - services returned by `ctx.get`.
 * @returns {{ctx: object, definitions: object[]}} the stub and the registrations.
 */
function makeContext(services) {
  const definitions = []
  const ctx = {
    tools: {
      register(definition) {
        definitions.push(definition)
        return () => {}
      },
      restrict() {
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

/** Run one tool call against a fresh registration. */
async function runTool(options, services, args = {}) {
  const { ctx, definitions } = makeContext(services)
  apply(ctx, options)
  assert.equal(definitions.length, 1, 'one tool is registered')
  const [definition] = definitions
  const exec = {
    agent: services.__agent,
    signal: new AbortController().signal,
    arguments: args,
  }
  const value = await definition.execute(args, exec)
  return { definition, value }
}

// 1. Model wording wins and is cleaned up.
{
  const agent = {
    session: makeSession(messages),
    model: { current: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
  }
  const { definition, value } = await runTool({}, {
    __agent: agent,
    llm: makeLlm([
      { type: 'text-delta', text: '«Добавлен плагин ' },
      { type: 'text-delta', text: 'описания сессии для коммитов.»' },
      { type: 'finish', reason: { kind: 'stop' } },
    ]),
  })
  assert.equal(definition.name, 'commit_summary')
  assert.equal(value.source, 'model')
  assert.equal(value.summary, 'Добавлен плагин описания сессии для коммитов')
  assert.deepEqual(value.files, ['src/plugin.js', 'src/new.js'], 'only files the session changed')
  const blocks = definition.output.render({}, value)
  assert.deepEqual(blocks, [{ type: 'text', text: 'Добавлен плагин описания сессии для коммитов' }])
}

// 2. Without any LLM service the local fallback still answers in Russian.
{
  const agent = { session: makeSession(messages), model: { current: () => undefined } }
  const { definition, value } = await runTool({}, { __agent: agent })
  assert.equal(value.source, 'heuristic')
  assert.match(value.summary, /^src: правки в 2 файлах$/u)
  assert.equal(value.fileCount, 2)
  const blocks = definition.output.render({}, value)
  assert.equal(blocks.length, 2, 'the subject and the reason are separate blocks')
  assert.equal(blocks[0].text, value.summary)
  assert.match(blocks[1].text, /^\(.+\)$/u)
}

// 3. A failed stream falls back and reports why.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { value } = await runTool({}, {
    __agent: agent,
    llm: makeLlm([{ type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'bad key' } } }]),
  })
  assert.equal(value.source, 'heuristic')
  assert.match(value.note, /bad key/u)
}

// 4. Long answers are cut at the requested length, config overrides are honoured.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const long = 'Очень длинное описание работы, которое никак не помещается в заголовок коммита и требует обрезки по границе слова'
  const { value } = await runTool({ maxLength: 40 }, {
    __agent: agent,
    llm: makeLlm([{ type: 'text-delta', text: long }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  assert.ok(value.summary.length <= 40, `summary is ${value.summary.length} chars`)
  assert.ok(value.summary.endsWith('…'))
}

// 5. An explicit route from config is used, and an empty log is handled.
{
  const agent = { session: makeSession([]), model: { current: () => undefined } }
  const { value } = await runTool({ provider: 'p', model: 'm' }, {
    __agent: agent,
    llm: makeLlm([{ type: 'text-delta', text: 'Изменений нет' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  assert.equal(value.source, 'model')
  assert.equal(value.summary, 'Изменений нет')
}

// 6. A missing session is a clear tool error, not a crash.
{
  const { ctx, definitions } = makeContext({})
  apply(ctx, {})
  await assert.rejects(
    () => definitions[0].execute({}, { signal: new AbortController().signal, agent: undefined }),
    /нет активной сессии/u,
  )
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
  const { value } = await runTool({}, { __agent: agent, llm })
  assert.equal(controls.reasoningEffort, 'minimal')
  assert.equal(controls.maxTokens, 1024)
  assert.equal(value.source, 'model')
  assert.equal(value.summary, 'Починен разбор журнала сессии')
}

// 8. Adapters that deliver the text only in `block-end` are still understood.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { value } = await runTool({}, {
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
  assert.equal(value.source, 'model')
  assert.equal(value.summary, 'Исправлено описание сессии')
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
    const { value } = await runTool({}, {
      __agent: agent,
      llm: makeLlm([{ type: 'text-delta', text: raw }, { type: 'finish', reason: { kind: 'stop' } }]),
    })
    assert.equal(value.source, 'model', `model answer kept for ${JSON.stringify(raw)}`)
    assert.equal(value.summary, expected)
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
  const { value } = await runTool({}, { __agent: agent })
  assert.equal(value.fileCount, 30, 'the real number of changed files is reported')
  assert.equal(value.files.length, 12, 'the file list stays capped')
  assert.equal(value.summary, 'src: правки в 30 файлах')
}

// 11. Truncation drops a trailing punctuation and a dangling preposition.
{
  const agent = { session: makeSession(messages), model: { current: () => ({ provider: 'p', model: 'm' }) } }
  const { value } = await runTool({ maxLength: 38 }, {
    __agent: agent,
    llm: makeLlm([
      { type: 'text-delta', text: 'Добавлен плагин описания сессии в проект для' },
      { type: 'finish', reason: { kind: 'stop' } },
    ]),
  })
  assert.equal(value.summary, 'Добавлен плагин описания сессии…')
  assert.ok(value.summary.length <= 38)
}

console.log('selftest: ok')
