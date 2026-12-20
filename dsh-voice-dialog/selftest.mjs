// Offline contract tests for the voice dialogue Host half.
// Run: node selftest.mjs
// Live long-form smoke test: node selftest.mjs --live
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  assistantTextBlocks,
  buildPreparedSpeech,
  buildSpeechPreparationRequest,
  buildSessionForm,
  buildWebSocketUrl,
  clearOptionsCache,
  createSpeechSession,
  englishAnnotationRanges,
  findFinalForTurn,
  findLatestFinal,
  normalizeConfig,
  normalizeSpeechPunctuation,
  normalizeSpeechStress,
  prepareSpeechForSynthesis,
  resolveSpeechRoute,
  speechText,
  spokenSpeechText,
  stripSpeechStress,
} from './index.js'

let passed = 0
function test(name, run) {
  try {
    run()
    passed += 1
    console.log(`ok ${passed} - ${name}`)
  } catch (error) {
    console.error(`FAIL - ${name}`)
    throw error
  }
}

async function asyncTest(name, run) {
  try {
    await run()
    passed += 1
    console.log(`ok ${passed} - ${name}`)
  } catch (error) {
    console.error(`FAIL - ${name}`)
    throw error
  }
}

const assistant = (seq, turn, step, id, content) => ({
  type: 'assistant/message', seq, data: { turn, step, message: { role: 'assistant', id, content } },
})
const turnEnd = (seq, turn, kind = 'completed') => ({ type: 'turn/end', seq, data: { turn, reason: { kind } } })

test('strips emphasis but keeps ordinary prose', () => {
  assert.equal(speechText('Привет, **мир**! Это _обычный_ ~~текст~~.'), 'Привет, мир! Это обычный текст.')
})

test('preserves explicit combining stress marks through Markdown cleaning', () => {
  assert.equal(
    speechText('В **за\u0301мке** стоял замо\u0301к, а Москва\u0301 — столица.'),
    'В за\u0301мке стоял замо\u0301к, а Москва\u0301 — столица.',
  )
})

test('normalizes common Russian stress spellings to vowel plus U+0301', () => {
  assert.equal(normalizeSpeechStress('з+амок и зам+ок'), 'за\u0301мок и замо\u0301к')
  assert.equal(
    normalizeSpeechStress('+армия, \u0301армия, сло\u0341во, сло\u00B4во, сло\u02B9во'),
    'а\u0301рмия, а\u0301рмия, сло\u0301во, сло\u0301во, сло\u0301во',
  )
  assert.equal(normalizeSpeechStress('сло\u0301\u0301во, с\u0301лово, ё\u0301лка'), 'сло\u0301во, слово, ёлка')
  assert.equal(normalizeSpeechStress('два+один, 2+один, C++ и cafe\u0301'), 'два+один, 2+один, C++ и cafe\u0301')
  assert.equal(normalizeSpeechStress('сло\u0301во'), 'сло\u0301во')
})

test('keeps English originals in the displayed prepared text and removes only their annotations from the spoken text', () => {
  const raw = 'Откройте браузер (browser) и запустите деплой (deploy). '
    + 'Проверьте C++ (C++), HTTP/2 (HTTP/2), e-mail (e-mail) и версию v2.0 (v2.0). '
    + 'Это вариант (a (nested) English) тоже не читается.'
  const prepared = buildPreparedSpeech(raw)
  assert.equal(prepared.text, 'Откройте браузер (browser) и запустите деплой (deploy). '
    + 'Проверьте C++ (C++), HTTP/2 (HTTP/2), e-mail (e-mail) и версию v2,0 (v2.0). '
    + 'Это вариант (a (nested) English) тоже не читается.')
  assert.equal(prepared.spokenText, 'Откройте браузер и запустите деплой. '
    + 'Проверьте C++, HTTP/2, e-mail и версию v2,0. '
    + 'Это вариант тоже не читается.')
  assert.deepEqual(prepared.annotations, [
    '(browser)', '(deploy)', '(C++)', '(HTTP/2)', '(e-mail)', '(v2.0)', '(a (nested) English)',
  ])
  assert.equal(prepared.spokenText.includes('(browser)'), false)
  assert.equal(prepared.spokenText.includes('HTTP/2)'), false)
  assert.equal(prepared.spokenText.includes('nested'), false)
})

test('does not put Russian stress into English annotations and preserves their exact spelling', () => {
  const auto = buildPreparedSpeech('В за\u0301мке стоит замо\u0301к, а бра\u0301узер (cafe\u0301 browser) откры\u0301т.', 'auto')
  assert.equal(auto.text, 'В за\u0301мке стоит замо\u0301к, а бра\u0301узер (cafe\u0301 browser) откры\u0301т.')
  assert.equal(auto.spokenText, 'В за\u0301мке стоит замо\u0301к, а бра\u0301узер откры\u0301т.')
  const off = buildPreparedSpeech('В за\u0301мке стоит замо\u0301к, бра\u0301узер (browser) открыт.', 'off')
  assert.equal(off.text, 'В замке стоит замок, браузер (browser) открыт.')
  assert.equal(off.spokenText, 'В замке стоит замок, браузер открыт.')
  assert.equal(stripSpeechStress('за\u0301мок, замо\u0301к и cafe\u0301'), 'замок, замок и cafe\u0301')
  assert.equal(spokenSpeechText('Слово (word), следующее (next).'), 'Слово, следующее.')
  assert.deepEqual(englishAnnotationRanges('Слово (word) и (браузер).'), [{ start: 6, end: 12 }])
})

test('normalizes punctuation of prepared speech text without touching words or stress marks', () => {
  assert.equal(
    normalizeSpeechPunctuation('Привет , мир !Как дела?Всё хорошо...Правда… Да.'),
    'Привет, мир! Как дела? Всё хорошо. Правда. Да.',
  )
  assert.equal(
    normalizeSpeechPunctuation('Это первое предложение.Второе предложение! Третье?'),
    'Это первое предложение. Второе предложение! Третье?',
  )
  assert.equal(
    normalizeSpeechPunctuation('Цена 1.5 рубля, версия 2.0.1 и дата 03.05.2026.'),
    'Цена 1,5 рубля, версия 2.0.1 и дата 03.05.2026.',
    'decimal dots become Russian decimal commas; versions and dates keep their dots',
  )
  assert.equal(
    normalizeSpeechPunctuation('Он сказал: «Привет!» И ушёл. «Как дела?» — спросил он.'),
    'Он сказал: «Привет!» И ушёл. «Как дела?» — спросил он.',
    'spacing around closing quotes stays correct',
  )
  assert.equal(
    normalizeSpeechPunctuation('Первый пункт\nВторой пункт,\nТретий пункт:'),
    'Первый пункт.\nВторой пункт.\nТретий пункт.',
    'each line ends with a sentence boundary for the synthesizer',
  )
  assert.equal(
    normalizeSpeechPunctuation('Слова за\u0301мок и замо\u0301к, Москва\u0301.'),
    'Слова за\u0301мок и замо\u0301к, Москва\u0301.',
    'combining stress marks and commas stay intact',
  )
  assert.equal(
    normalizeSpeechPunctuation('Число 12:30, сайт example.com, сокращение т.е. осталось.'),
    'Число 12:30, сайт example.com, сокращение т.е. осталось.',
    'times, domains and abbreviations are not split by the spacing rules',
  )
  assert.equal(normalizeSpeechPunctuation('Что?! Да!!! Нет??'), 'Что? Да! Нет?')
  assert.equal(normalizeSpeechPunctuation('Пробел перед точкой . И после запятой,слово.'), 'Пробел перед точкой. И после запятой, слово.')
  assert.equal(normalizeSpeechPunctuation('Точка с запятой;следующее предложение'), 'Точка с запятой; следующее предложение.')
  assert.equal(normalizeSpeechPunctuation(''), '')
  assert.equal(normalizeSpeechPunctuation(null), '')
})

test('drops fenced code, inline code, link destinations and bare URLs', () => {
  const md = [
    'Начнём с простого.',
    '',
    '```js',
    'const secret = 1',
    '```',
    '',
    'Запустите `npm run secret`, затем смотрите [документацию](https://example.com/docs "подсказка").',
    '',
    'Голый адрес: https://example.com/a?b=1.',
  ].join('\n')
  assert.equal(speechText(md), [
    'Начнём с простого.',
    'Запустите, затем смотрите документацию.',
    'Голый адрес.',
  ].join('\n'))
})

test('drops tables, images, HTML, footnotes and reasoning wrappers', () => {
  const md = [
    '<think>секретное рассуждение</think>',
    'Видимый ответ[^1].',
    '',
    '| Команда | Значение |',
    '| --- | ---: |',
    '| secret | 42 |',
    '',
    '![схема](diagram.png)',
    '',
    'См. <a href="https://example.com">сайт</a> и <https://example.com/raw>.',
    'Код <code>const nope = 1</code> и <pre>print("hidden")</pre> не читается.',
    '',
    '[^1]: Сноска не читается.',
  ].join('\n')
  assert.equal(speechText(md), 'Видимый ответ.\nСм. сайт и.\nКод и не читается.')
})

test('drops paired and unclosed thinking/reasoning wrappers', () => {
  assert.equal(
    speechText('Начало. <thinking>черновик</thinking> Ответ. <reasoning>скрытое</reasoning> Конец.'),
    'Начало.\nОтвет.\nКонец.',
  )
  assert.equal(
    speechText('Видимый ответ.\n<reasoning>незакрытое рассуждение\nи его продолжение'),
    'Видимый ответ.',
  )
})

test('keeps headings, list labels and quote text without markers', () => {
  const md = [
    '## Итог',
    '',
    '> Важная цитата',
    '',
    '- Первый пункт',
    '- [x] Второй пункт',
    '',
    '1. Третий пункт',
  ].join('\n')
  assert.equal(speechText(md), 'Итог\nВажная цитата\nПервый пункт\nВторой пункт\nТретий пункт')
})

test('removes indented code and unclosed fenced code', () => {
  assert.equal(speechText('До кода.\n\n    const hidden = 1\n\nПосле кода.'), 'До кода.\nПосле кода.')
  assert.equal(speechText('До.\n\n```python\nprint("hidden")\n\nПосле.'), 'До.')
})

test('removes fenced code inside blockquotes and nested lists', () => {
  assert.equal(speechText('> ~~~python\n> password = "hunter2"\n> ~~~\n\nОбычный хвост.'), 'Обычный хвост.')
  assert.equal(speechText('- Пункт\n  ```js\n  const hidden = 1\n  ```\n\nОбычный хвост.'), 'Пункт\nОбычный хвост.')
})

test('removes multiline footnote definitions, formulas and nested-parenthesis link targets', () => {
  const md = [
    'Видимый ответ[^1].',
    '',
    '[^1]: первая строка сноски',
    '    Продолжение секретной сноски.',
    '',
    'Формула $$\\frac{secret}{answer}$$ и $x^2$ не читаются, а цена $20 остаётся.',
    '',
    'См. [статью](https://en.wikipedia.org/wiki/Foo_(bar_(baz))) далее.',
  ].join('\n')
  assert.equal(speechText(md), [
    'Видимый ответ.',
    'Формула и не читаются, а цена $20 остаётся.',
    'См. статью далее.',
  ].join('\n'))
})

test('reads only text blocks, never reasoning or tool calls', () => {
  const message = {
    role: 'assistant',
    content: [
      { type: 'reasoning', text: 'Не читать это.' },
      { type: 'text', text: 'Обычный **текст**.' },
      { type: 'tool-call', id: 'call', name: 'write', arguments: '{}' },
      { type: 'text', text: '`const nope = 1`' },
    ],
  }
  assert.equal(assistantTextBlocks(message), 'Обычный **текст**.\n\n`const nope = 1`')
})

test('takes only the final assistant message of a completed turn', () => {
  const events = [
    assistant(2, 1, 1, 'm1', [
      { type: 'text', text: 'Промежуточный текст перед инструментом.' },
      { type: 'tool-call', id: 't1', name: 'pwsh', arguments: '{}' },
    ]),
    { type: 'tool/result', seq: 3, data: { turn: 1, step: 1, message: { role: 'tool', content: [{ type: 'text', text: 'Секретный вывод инструмента' }] } } },
    assistant(4, 1, 2, 'm2', [
      { type: 'reasoning', text: 'Размышление не читается.' },
      { type: 'text', text: 'Финальный **ответ**.\n\n```js\nconst hidden = 1\n```\n\n[Подробнее](https://example.com)' },
    ]),
    turnEnd(5, 1),
  ]
  const final = findLatestFinal(events)
  assert.equal(final.seq, 4)
  assert.equal(final.turn, 1)
  assert.equal(final.messageId, 'm2')
  assert.equal(final.text, 'Финальный ответ.\nПодробнее')
  assert.match(final.sourceText, /\*\*ответ\*\*/)
  assert.match(final.sourceText, /```js/)
  assert.match(final.sourceText, /https:\/\/example\.com/)
  assert.equal(final.sourceText.includes('Размышление'), false, 'reasoning is not part of the preparation source')
  assert.equal(findFinalForTurn(events, 1)?.text, 'Финальный ответ.\nПодробнее')
  // The public metadata returned to the browser never carries the text.
  const serialized = JSON.stringify({ seq: final.seq, turn: final.turn, chars: final.chars })
  assert.equal(serialized.includes('Финальный'), false)
})

test('never selects an intermediate message that still calls a tool', () => {
  const events = [
    assistant(2, 1, 1, 'm1', [
      { type: 'text', text: 'Сейчас проверю.' },
      { type: 'tool-call', id: 't1', name: 'pwsh', arguments: '{}' },
    ]),
    turnEnd(3, 1),
  ]
  assert.equal(findLatestFinal(events), null)
})

test('ignores aborted, failed and reasoning-only turns and keeps the previous completed answer', () => {
  const events = [
    assistant(2, 1, 1, 'm1', [{ type: 'reasoning', text: 'думаю' }, { type: 'text', text: 'Первый готовый ответ.' }]),
    turnEnd(3, 1),
    assistant(5, 2, 1, 'm2', [{ type: 'text', text: 'Этот текст не должен читаться.' }]),
    turnEnd(6, 2, 'aborted'),
    assistant(8, 3, 1, 'm3', [{ type: 'reasoning', text: 'только мысли' }]),
    turnEnd(9, 3),
    assistant(11, 4, 1, 'm4', [{ type: 'text', text: 'Текст при ошибке.' }]),
    turnEnd(12, 4, 'error'),
  ]
  const final = findLatestFinal(events)
  assert.equal(final.seq, 2)
  assert.equal(final.text, 'Первый готовый ответ.')
})

test('a later completed turn replaces the earlier answer', () => {
  const events = [
    assistant(2, 1, 1, 'm1', [{ type: 'text', text: 'Старый ответ.' }]),
    turnEnd(3, 1),
    assistant(5, 2, 1, 'm2', [{ type: 'text', text: 'Новый ответ.' }]),
    turnEnd(6, 2),
  ]
  assert.equal(findLatestFinal(events).seq, 5)
  assert.equal(findLatestFinal(events).text, 'Новый ответ.')
})

test('builds a dedicated speech-preparation prompt and resolves the session model first', () => {
  const request = buildSpeechPreparationRequest('Ответ с **разметкой** и `кодом`.')
  assert.match(request.system, /синтеза/)
  assert.match(request.system, /только сам текст/)
  assert.match(request.system, /без Markdown/)
  assert.match(request.system, /Не добавляй факты/)
  assert.match(request.system, /Передай в устном тексте всё содержание/, 'the spoken text must cover the complete answer')
  assert.match(request.system, /Не сокращай и не опускай/i, 'the model must not be allowed to leave out secondary details')
  assert.doesNotMatch(request.system, /опусти второстепенные|перескажи главное/i, 'the preparation request must not ask for a summary')
  assert.match(request.system, /литературной, правильной пунктуацией/)
  assert.match(request.system, /запятые в придаточных/)
  assert.match(request.system, /Каждое предложение завершай точкой/)
  assert.match(request.system, /короткими законченными предложениями/)
  assert.match(request.system, /Не используй многоточие/)
  assert.match(request.system, /десятичные дроби записывай словами/)
  assert.match(request.system, /произносятся именно по-английски/, 'English terms use Russian pronunciation, not letter-by-letter reading')
  assert.match(request.system, /браузер \(browser\)/)
  assert.match(request.system, /кэш \(cache\)/)
  assert.match(request.system, /скобки с английским оригиналом/i)
  assert.match(request.system, /этот английский текст не произносится/i)
  assert.match(request.system, /Не добавляй.*знаки ударения/)
  assert.doesNotMatch(request.system, /U\+0301/, 'the default preparation must not request unsupported stress marks')
  assert.doesNotMatch(request.system, /за\u0301мок/)
  const allStress = buildSpeechPreparationRequest('Замок.', 'ALL')
  assert.match(allStress.system, /в каждом многосложном русском слове/)
  assert.match(allStress.system, /U\+0301/)
  assert.match(allStress.system, /за\u0301мок/)
  assert.match(allStress.system, /бра\u0301узер \(browser\)/)
  const autoStress = buildSpeechPreparationRequest('Замок.', 'auto')
  assert.match(autoStress.system, /омографах/)
  assert.match(autoStress.system, /Не расставляй знаки механически/)
  assert.match(autoStress.system, /U\+0301/)
  const noStress = buildSpeechPreparationRequest('Замок.', 'off')
  assert.match(noStress.system, /Не добавляй в текст знаки ударения/)
  assert.doesNotMatch(noStress.system, /U\+0301/)
  assert.match(request.user, /\*\*разметкой\*\*/)
  const ctx = {
    get(name) {
      if (name === 'agents') return { get: (id) => id === 's1' ? { model: { current: () => ({ provider: 'agent-p', model: 'agent-m' }) } } : undefined }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-p', model: 'default-m' }) }
      return undefined
    },
  }
  assert.deepEqual(resolveSpeechRoute(ctx, 's1', normalizeConfig({})), { provider: 'agent-p', model: 'agent-m' })
  assert.deepEqual(resolveSpeechRoute({ get: (name) => name === 'agentDefaultModel' ? ctx.get(name) : undefined }, 's1', normalizeConfig({})), { provider: 'default-p', model: 'default-m' })
  assert.deepEqual(resolveSpeechRoute(ctx, 's1', normalizeConfig({ provider: 'explicit-p', model: 'explicit-m' })), { provider: 'explicit-p', model: 'explicit-m' })
  assert.equal(resolveSpeechRoute({ get: () => undefined }, 's1', normalizeConfig({})), undefined)
})

await asyncTest('prepares a separate cleaned text and resolves only after a clean stop finish', async () => {
  const calls = []
  let markStarted
  let release
  const started = new Promise((resolve) => { markStarted = resolve })
  const gate = new Promise((resolve) => { release = resolve })
  const ctx = {
    get(name) {
      if (name === 'agents') {
        return { get: (id) => {
          assert.equal(id, 's1')
          return { model: { current: () => ({ provider: 'session-p', model: 'session-m' }) } }
        } }
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-p', model: 'default-m' }) }
      if (name === 'llm') {
        return { stream(options) {
          calls.push(options)
          return (async function* () {
            markStarted()
            yield { type: 'start', index: 0 }
            yield { type: 'text-delta', text: 'Вот ' }
            yield { type: 'reasoning-delta', text: 'НЕ ПЕРЕДАВАТЬ В СИНТЕЗ' }
            await gate
            yield { type: 'text-delta', text: '**готовый** текст.' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        } }
      }
      return undefined
    },
  }
  const config = normalizeConfig({ provider: undefined, model: undefined, speechMaxTokens: 777, prepareTimeoutMs: 20000 })
  let settled = false
  const pending = prepareSpeechForSynthesis(ctx, config, 'Исходный **ответ** с [ссылкой](https://example.com).', 's1', new AbortController().signal)
    .then((value) => { settled = true; return value })
  await started
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(settled, false, 'must not resolve while the auxiliary model is still streaming')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].provider, 'session-p', 'the session model wins over the deployment default')
  assert.equal(calls[0].model, 'session-m')
  assert.equal(calls[0].maxTokens, 777)
  assert.match(calls[0].system, /синтеза/)
  assert.equal(calls[0].messages.length, 1)
  assert.match(calls[0].messages[0].content[0].text, /Исходный \*\*ответ\*\*/)
  assert.equal(Object.hasOwn(calls[0], 'tools'), false, 'the auxiliary call has no tools')
  release()
  const prepared = await pending
  assert.equal(prepared.text, 'Вот готовый текст.', 'reasoning deltas are excluded and markup is cleaned')
  assert.equal(prepared.spokenText, 'Вот готовый текст.')
  assert.notEqual(prepared.spokenText, speechText('Исходный **ответ** с [ссылкой](https://example.com).'))
})

await asyncTest('uses the prepared-call path, picks the least advertised reasoning effort by default and accepts block-end text', async () => {
  let prepareSeen
  let streamSeen
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        async prepareCall(config, _signal, configure) {
          prepareSeen = config
          const controls = configure(
            { temperature: 0.2, maxTokens: config.maxTokens, reasoningEffort: 'medium' },
            { reasoning: { efforts: [{ id: 'minimal' }, { id: 'medium' }, { id: 'high' }] } },
          )
          return {
            config: { ...config, ...controls },
            stream(options) {
              streamSeen = options
              return (async function* () {
                yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Целый **устный** текст.' } }
                yield { type: 'finish', reason: { kind: 'stop' } }
              })()
            },
          }
        },
        stream() { throw new Error('the prepared-call path must be preferred') },
      }
    },
  }
  const config = normalizeConfig({ provider: 'p', model: 'm', speechMaxTokens: 900 })
  const prepared = await prepareSpeechForSynthesis(ctx, config, 'Что-то в коде.', 's1', new AbortController().signal)
  assert.equal(prepared.text, 'Целый устный текст.')
  assert.equal(prepared.spokenText, 'Целый устный текст.')
  assert.equal(prepareSeen.provider, 'p')
  assert.equal(prepareSeen.model, 'm')
  assert.equal(prepareSeen.maxTokens, 900)
  assert.equal(streamSeen.reasoningEffort, 'minimal', 'the silent helper wait must use the least advertised reasoning effort')
  assert.equal(streamSeen.temperature, 0.2)
  assert.equal(streamSeen.maxTokens, 900)

  streamSeen = undefined
  const inherited = await prepareSpeechForSynthesis(
    ctx,
    normalizeConfig({ provider: 'p', model: 'm', speechMaxTokens: 900, prepareReasoning: 'inherit' }),
    'Что-то в коде.',
    's1',
    new AbortController().signal,
  )
  assert.equal(inherited.text, 'Целый устный текст.')
  assert.equal(streamSeen.reasoningEffort, 'medium', 'prepareReasoning: inherit restores the session effort')
})

await asyncTest('the plain stream path also selects the least reasoning effort when model metadata is available', async () => {
  let streamSeen
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        async resolveModelInfo() {
          return { reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] } }
        },
        stream(options) {
          streamSeen = options
          return (async function* () {
            yield { type: 'text-delta', text: 'Готовый текст.' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const prepared = await prepareSpeechForSynthesis(
    ctx,
    normalizeConfig({ provider: 'p', model: 'm' }),
    'Ответ.',
    's1',
    new AbortController().signal,
  )
  assert.equal(prepared.spokenText, 'Готовый текст.')
  assert.equal(streamSeen.reasoningEffort, 'low')
})

await asyncTest('normalizes stress marks in the prepared text and passes the configured stress mode to the model', async () => {
  let streamSeen
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        stream(options) {
          streamSeen = options
          return (async function* () {
            yield { type: 'text-delta', text: 'В з+амке стоял замо\u0301к.' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const config = normalizeConfig({ provider: 'p', model: 'm', stressMode: 'all' })
  const prepared = await prepareSpeechForSynthesis(ctx, config, 'Замок.', 's1', new AbortController().signal)
  assert.equal(prepared.text, 'В за\u0301мке стоял замо\u0301к.')
  assert.equal(prepared.spokenText, 'В за\u0301мке стоял замо\u0301к.')
  assert.match(streamSeen.system, /в каждом многосложном русском слове/)
  assert.match(streamSeen.system, /U\+0301/)
})

await asyncTest('normalizes punctuation after cleaning and before caching the prepared text', async () => {
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        stream() {
          return (async function* () {
            yield { type: 'text-delta', text: 'В за\u0301мке стоял замо\u0301к...Цена 1.5 рубля , версия 2.0.1.' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const prepared = await prepareSpeechForSynthesis(ctx, normalizeConfig({ provider: 'p', model: 'm' }), 'Замок.', 's1', new AbortController().signal)
  assert.equal(prepared.text, 'В замке стоял замок. Цена 1,5 рубля, версия 2.0.1.')
  assert.equal(prepared.spokenText, prepared.text)
})

await asyncTest('normalizes an English annotated preparation and sends only the annotation-free spoken form', async () => {
  const ctx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        stream() {
          return (async function* () {
            yield { type: 'text-delta', text: 'Откро́йте бра́узер (browser) и запусти́те C++ (C++).' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const prepared = await prepareSpeechForSynthesis(
    ctx,
    normalizeConfig({ provider: 'p', model: 'm', stressMode: 'auto' }),
    'Откройте браузер и запустите C++.',
    's1',
    new AbortController().signal,
  )
  assert.equal(prepared.text, 'Откро́йте бра́узер (browser) и запусти́те C++ (C++).')
  assert.equal(prepared.spokenText, 'Откро́йте бра́узер и запусти́те C++.')
  const off = await prepareSpeechForSynthesis(
    ctx,
    normalizeConfig({ provider: 'p', model: 'm' }),
    'Откройте браузер и запустите C++.',
    's1',
    new AbortController().signal,
  )
  assert.equal(off.text, 'Откройте браузер (browser) и запустите C++ (C++).')
  assert.equal(off.spokenText, 'Откройте браузер и запустите C++.')
})

await asyncTest('rejects truncated, unfinished, failed, empty and markup-only preparations without a raw fallback', async () => {
  const fakeCtx = (chunks) => ({
    get(name) {
      if (name !== 'llm') return undefined
      return { stream() { return (async function* () { for (const chunk of chunks) yield chunk })() } }
    },
  })
  const config = normalizeConfig({ provider: 'p', model: 'm' })
  const signal = new AbortController().signal
  const cases = [
    ['max tokens', [{ type: 'text-delta', text: 'Обрезанный текст' }, { type: 'finish', reason: { kind: 'max-tokens' } }], /лимит токенов/],
    ['missing finish', [{ type: 'text-delta', text: 'Оборванный текст' }], /оборвался/],
    ['error finish', [{ type: 'text-delta', text: 'Часть' }, { type: 'finish', reason: { kind: 'error', failure: { message: 'provider failed' } } }], /provider failed/],
    ['aborted finish', [{ type: 'text-delta', text: 'Часть' }, { type: 'finish', reason: { kind: 'aborted', failure: { message: 'cancelled' } } }], /cancelled/],
    ['empty answer', [{ type: 'finish', reason: { kind: 'stop' } }], /не вернула текст/],
    ['markup only', [{ type: 'text-delta', text: '```js\nconst hidden = 1\n```' }, { type: 'finish', reason: { kind: 'stop' } }], /не вернула текст/],
  ]
  for (const [label, chunks, expected] of cases) {
    await assert.rejects(prepareSpeechForSynthesis(fakeCtx(chunks), config, 'Полный исходный ответ.', 's1', signal), expected, label)
  }
  await assert.rejects(prepareSpeechForSynthesis({ get: () => undefined }, config, 'Ответ.', 's1', signal), /не найден|недоступна/)
})

test('normalizes config and discovers the WebSocket URL without hard-coded voices', () => {
  assert.deepEqual(normalizeConfig({ baseUrl: 'not a url', mode: 'INSTRUCT2', spkId: ' saved ' }), {
    baseUrl: 'http://127.0.0.1:50000',
    mode: 'instruct2',
    spkId: 'saved',
    language: 'Russian',
    leadSeconds: undefined,
    seed: undefined,
    targetTokens: undefined,
    flowSteps: undefined,
    boundaryOverlapMs: undefined,
    provider: undefined,
    model: undefined,
    prepareTimeoutMs: 120000,
    prepareReasoning: 'fast',
    speechMaxTokens: 32768,
    stressMode: 'off',
  })
  assert.equal(normalizeConfig({ seed: '42' }).seed, 42)
  assert.equal(normalizeConfig({ language: ' ru ' }).language, 'ru')
  assert.equal(normalizeConfig({ language: '' }).language, '', 'an explicit empty language lets the server choose its language mode')
  assert.equal(normalizeConfig({ stressMode: 'ALL' }).stressMode, 'all')
  assert.equal(normalizeConfig({ stressMode: 'off' }).stressMode, 'off')
  assert.equal(normalizeConfig({ stressMode: 'auto' }).stressMode, 'auto')
  assert.equal(normalizeConfig({ stressMode: 'unknown' }).stressMode, 'off')
  assert.equal(normalizeConfig({ prepareReasoning: 'inherit' }).prepareReasoning, 'inherit')
  assert.equal(normalizeConfig({ prepareReasoning: 'unknown' }).prepareReasoning, 'fast')
  assert.equal(normalizeConfig({ provider: 'only-provider' }).provider, undefined, 'a route needs both provider and model')
  const boundedRoute = normalizeConfig({
    provider: '  custom ', model: ' custom-model ', prepareTimeoutMs: '1', speechMaxTokens: 99999999,
  })
  assert.equal(boundedRoute.provider, 'custom')
  assert.equal(boundedRoute.model, 'custom-model')
  assert.equal(boundedRoute.prepareTimeoutMs, 5000)
  assert.equal(boundedRoute.speechMaxTokens, 32768)
  assert.equal(buildWebSocketUrl('https://voice.local:5443/proxy', 'abc/DEF'), 'wss://voice.local:5443/proxy/ws/longform/abc%2FDEF')
})

test('builds a synthesis form containing only cleaned text and synthesis settings', () => {
  const options = {
    modes: [{ value: 'zero_shot' }, { value: 'cross_lingual' }],
    saved_voices: ['voice-a', 'voice-b'],
    default_voice: 'voice-b',
    pretrained_voices: [],
    sampling_supported: true,
    defaults: {
      seed: 9999,
      flow_steps: 6,
      target_tokens: 120,
      boundary_overlap_ms: 10,
      sampling: { top_p: 0.8, top_k: 25, win_size: 10, tau_r: 0.1 },
    },
  }
  const config = normalizeConfig({ mode: 'unknown', leadSeconds: 30, targetTokens: 120 })
  const { form, mode, voice } = buildSessionForm('Обычный текст.', options, config)
  const entries = Object.fromEntries([...form.entries()])
  assert.equal(mode, 'zero_shot')
  assert.equal(voice, 'voice-b')
  assert.equal(entries.tts_text, 'Обычный текст.')
  assert.equal(entries.mode, 'zero_shot')
  assert.equal(entries.spk_id, 'voice-b')
  assert.equal(entries.lead_seconds, '30')
  assert.equal(entries.target_tokens, '120')
  assert.equal(entries.flow_steps, '6', 'the built-in player default is posted unless overridden')
  assert.equal(entries.boundary_overlap_ms, '10')
  assert.equal(entries.top_p, '0.8')
  assert.equal(entries.top_k, '25')
  assert.equal(entries.win_size, '10')
  assert.equal(entries.tau_r, '0.1')
  assert.equal(entries.seed, undefined, 'a random seed stays random unless explicitly configured')
  assert.deepEqual(Object.keys(entries).sort(), [
    'boundary_overlap_ms', 'flow_steps', 'lead_seconds', 'mode', 'spk_id', 'target_tokens',
    'tau_r', 'top_k', 'top_p', 'tts_text', 'win_size',
  ])

  const explicit = buildSessionForm('Текст.', options, normalizeConfig({
    spkId: 'voice-a', seed: 42, flowSteps: 8, boundaryOverlapMs: 0,
  }))
  const explicitEntries = Object.fromEntries([...explicit.form.entries()])
  assert.equal(explicitEntries.spk_id, 'voice-a')
  assert.equal(explicitEntries.seed, '42')
  assert.equal(explicitEntries.flow_steps, '8')
  assert.equal(explicitEntries.boundary_overlap_ms, '0')
  assert.equal(explicitEntries.target_tokens, '120')

  const noSampling = buildSessionForm('Текст.', { ...options, sampling_supported: false }, normalizeConfig({}))
  assert.equal(Object.fromEntries([...noSampling.form.entries()]).top_p, undefined)
})

test('uses the OmniVoice capability profile without CosyVoice-only fields', () => {
  const options = {
    modes: [{ value: 'zero_shot' }, { value: 'cross_lingual' }, { value: 'instruct2' }],
    saved_voices: ['test6'],
    default_voice: 'test6',
    pretrained_voices: [],
    languages: ['English', 'Russian'],
    sampling_supported: false,
    defaults: {
      seed: null,
      flow_steps: null,
      target_tokens: 120,
      boundary_overlap_ms: 10,
      sampling: {},
    },
    steps: { default: 32, fast: 16 },
  }
  const adaptive = Object.fromEntries([
    ...buildSessionForm('Проверка.', options, normalizeConfig({ leadSeconds: 90 })).form.entries(),
  ])
  assert.equal(adaptive.language, 'Russian')
  assert.equal(adaptive.target_tokens, '120')
  assert.equal(adaptive.boundary_overlap_ms, '10')
  assert.equal(adaptive.flow_steps, undefined, 'omitting flow_steps keeps OmniVoice adaptive 32 -> 16 steps')
  assert.equal(adaptive.top_p, undefined)
  assert.equal(adaptive.top_k, undefined)
  assert.equal(adaptive.win_size, undefined)
  assert.equal(adaptive.tau_r, undefined)

  const fixed = Object.fromEntries([
    ...buildSessionForm('Проверка.', options, normalizeConfig({ language: 'ru', flowSteps: 16 })).form.entries(),
  ])
  assert.equal(fixed.flow_steps, '16')
  assert.equal(fixed.language, 'ru')

  const unavailable = Object.fromEntries([
    ...buildSessionForm('Проверка.', { ...options, languages: ['English'] }, normalizeConfig({})).form.entries(),
  ])
  assert.equal(unavailable.language, undefined, 'never send a language the server does not advertise')
  assert.throws(
    () => buildSessionForm('Проверка.', { ...options, modes: [{ value: 'instruct2' }] }, normalizeConfig({})),
    /совместимого режима/,
    'do not select a mode that needs an uploaded clip and instruction text',
  )
  assert.match(buildSpeechPreparationRequest('Ответ.').system, /числа, даты, время, проценты/)
  assert.match(buildSpeechPreparationRequest('Ответ.').system, /Не используй сокращения и аббревиатуры/)
  assert.match(buildSpeechPreparationRequest('Ответ.').system, /OmniVoice не имеет надёжного управления русским ударением/)
  assert.equal(buildSpeechPreparationRequest('Ответ пока не проверен.').system.includes('CosyVoice3'), false)
})

await asyncTest('createSpeechSession discovers options once, posts only the text, and returns stream details', async () => {
  clearOptionsCache()
  const calls = []
  let posted = []
  const fakeFetch = async (url, init = {}) => {
    calls.push(String(url))
    if (String(url).endsWith('/longform/options')) {
      return new Response(JSON.stringify({
        modes: [{ value: 'zero_shot' }],
        saved_voices: ['voice-a'],
        default_voice: 'voice-a',
        pretrained_voices: [],
        sampling_supported: true,
        defaults: {
          seed: 9999,
          flow_steps: 6,
          target_tokens: 120,
          boundary_overlap_ms: 10,
          sampling: { top_p: 0.8, top_k: 25, win_size: 10, tau_r: 0.1 },
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    assert.equal(String(url), 'http://voice.test:50000/longform/sessions')
    assert.equal(init.method, 'POST')
    posted.push(Object.fromEntries([...init.body.entries()]))
    return new Response(JSON.stringify({ session_id: 'tts-123', sample_rate: 24000, segments: 2, spk_id: 'voice-a', settings: { seed: 1 } }), {
      status: 200, headers: { 'content-type': 'application/json' },
    })
  }
  const config = normalizeConfig({ baseUrl: 'http://voice.test:50000/', leadSeconds: 90 })
  const first = await createSpeechSession(config, 'Только этот текст.', undefined, { fetch: fakeFetch })
  const second = await createSpeechSession(config, 'И этот текст.', undefined, { fetch: fakeFetch })
  assert.equal(first.wsUrl, 'ws://voice.test:50000/ws/longform/tts-123')
  assert.equal(first.sampleRate, 24000)
  assert.equal(first.segments, 2)
  assert.equal(first.spkId, 'voice-a')
  assert.equal(second.wsUrl, first.wsUrl)
  assert.equal(calls.filter((url) => url.endsWith('/longform/options')).length, 1, 'capabilities are discovered once and cached')
  assert.equal(posted.length, 2)
  assert.deepEqual(Object.keys(posted[0]).sort(), [
    'boundary_overlap_ms', 'flow_steps', 'lead_seconds', 'mode', 'spk_id', 'target_tokens',
    'tau_r', 'top_k', 'top_p', 'tts_text', 'win_size',
  ])
  assert.equal(posted[0].tts_text, 'Только этот текст.')
  assert.equal(posted[0].flow_steps, '6')
  assert.equal(posted[0].seed, undefined, 'random seed is left to the service')
  assert.equal(JSON.stringify(posted).includes('reasoning'), false)
  clearOptionsCache()
})

await asyncTest('createSpeechSession surfaces server detail and rejects malformed sessions', async () => {
  clearOptionsCache()
  const optionsResponse = () => new Response(JSON.stringify({ modes: [{ value: 'zero_shot' }], saved_voices: ['v'], default_voice: 'v' }), { status: 200 })
  const rejectedConfig = normalizeConfig({ baseUrl: 'http://reject.test:50000' })
  await assert.rejects(
    createSpeechSession(rejectedConfig, 'Текст', undefined, {
      fetch: async (url) => String(url).endsWith('/options') ? optionsResponse() : new Response(JSON.stringify({ detail: 'The selected saved voice is not available.' }), { status: 400 }),
    }),
    (error) => error.code === 'TTS_REJECTED' && error.httpStatus === 422 && error.message.includes('selected saved voice'),
  )
  clearOptionsCache()
  const brokenConfig = normalizeConfig({ baseUrl: 'http://broken.test:50000' })
  await assert.rejects(
    createSpeechSession(brokenConfig, 'Текст', undefined, {
      fetch: async (url) => String(url).endsWith('/options') ? optionsResponse() : new Response('{}', { status: 200 }),
    }),
    (error) => error.code === 'TTS_PROTOCOL',
  )
  clearOptionsCache()
})

await asyncTest('client source registers both slots, the private API and the Web Audio/PCM stream path', async () => {
  const source = await readFile(new URL('./client.js', import.meta.url), 'utf8')
  assert.equal(source.includes("ctx.slots.inject('conversation.input.right'"), true)
  assert.equal(source.includes("ctx.slots.inject('conversation.input.overlay'"), true)
  assert.equal(source.includes('/api/dsh-voice-dialog'), true)
  assert.equal(source.includes('new WebSocket(details.wsUrl)'), true)
  assert.equal(source.includes("type: 'credit'"), true)
  assert.equal(source.includes("type: 'underrun'"), true)
  assert.equal(source.includes("type: 'cancel'"), true)
  assert.equal(source.includes('createBuffer(1, frames, sampleRate)'), true)
  assert.equal(source.includes('START_BUFFER_SECONDS = 2.5'), true)
  assert.equal(source.includes('SMOOTH_START_BUFFER_SECONDS = 5'), true)
  assert.equal(source.includes('MAX_BUFFER_SECONDS = 10'), true)
  assert.equal(source.includes('TTS_SHORT_AUDIO'), true)
  assert.equal(source.includes('MAX_PLAY_ATTEMPTS'), false)
  assert.equal(source.includes('@deepseek-ai/dsh-client-ui-primitives'), false)
  assert.equal(source.includes('useDocumentPortal'), true)
  assert.equal(source.includes('/speech-text'), true)
  assert.equal(source.includes('data-dsh-voice-text-dialog'), true)
  assert.equal(source.includes('React.useLayoutEffect'), true)
  assert.equal(source.includes('data-dsh-voice-text-copy-status'), true)
  assert.equal(source.includes('flex: 0 0 auto'), true)
})

if (process.argv.includes('--live')) {
  await asyncTest('live long-form stream returns PCM and done', async () => {
    assert.equal(typeof WebSocket, 'function', 'Node 24+ built-in WebSocket is required for --live')
    clearOptionsCache()
    const config = normalizeConfig({ baseUrl: 'http://127.0.0.1:50000' })
    const speech = await createSpeechSession(config, 'Привет! Это короткая проверка озвучивания.')
    assert.equal(speech.sampleRate, 24000)
    assert.ok(speech.wsUrl.startsWith('ws://127.0.0.1:50000/ws/longform/'))
    let bytes = 0
    let frames = 0
    let events = 0
    let done = false
    let reportedSampleRate = 0
    const ws = new WebSocket(speech.wsUrl)
    ws.binaryType = 'arraybuffer'
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { try { ws.close() } catch {} ; reject(new Error('live TTS timeout')) }, 180000)
      ws.addEventListener('message', (event) => {
        if (typeof event.data === 'string') {
          let message
          try { message = JSON.parse(event.data) } catch { return }
          events += 1
          if (message.type === 'started') reportedSampleRate = Number(message.sample_rate) || 0
          else if (message.type === 'done') {
            done = true
            clearTimeout(timer)
            ws.close()
            resolve()
          } else if (message.type === 'error') {
            clearTimeout(timer)
            reject(new Error(`TTS error: ${message.message}`))
          }
        } else {
          const size = event.data.byteLength
          bytes += size
          frames += 1
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'credit', seconds: size / 2 / (reportedSampleRate || speech.sampleRate) }))
        }
      })
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('live WebSocket error')) })
      ws.addEventListener('close', () => {
        if (!done) { clearTimeout(timer); reject(new Error('live WebSocket closed before done')) }
      })
    })
    assert.equal(done, true)
    assert.ok(frames > 0 && bytes > 0, 'audio bytes were received')
    assert.equal(reportedSampleRate, 24000)
    assert.equal(bytes % 2, 0, 'PCM16 frames are sample-aligned')
    console.log(`live: ${bytes} bytes, ${frames} frames, ${events} JSON events, ${(bytes / 2 / reportedSampleRate).toFixed(2)} s audio`)
  })
}

console.log(`\n${passed} checks passed`)
