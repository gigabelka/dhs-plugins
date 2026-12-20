// End-to-end Host-route check: real HTTP handlers, real SSE, a gated fake LLM
// and the real local TTS. It proves that only the completely prepared auxiliary
// text reaches CosyVoice and never the original assistant answer.
import assert from 'node:assert/strict'
import http from 'node:http'
import { apply, buildPreparedSpeech, clearOptionsCache, speechText } from './index.js'

const realFetch = globalThis.fetch
const ttsPosts = []
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  if (url.startsWith('http://127.0.0.1:50000/longform/sessions') && init?.body && typeof init.body.entries === 'function') {
    ttsPosts.push(Object.fromEntries([...init.body.entries()]))
  }
  return realFetch(input, init)
}

const sessionId = 'session-route-test'
let events = [
  { type: 'assistant/message', seq: 2, data: { turn: 1, step: 1, message: { role: 'assistant', id: 'm1', content: [
    { type: 'reasoning', text: 'НЕ ЧИТАТЬ: скрытое рассуждение' },
    { type: 'text', text: 'Первый **готовый** ответ. `const hidden = 1`\n\n[Документация](https://example.com/secret)' },
  ] } } },
  { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'completed' } } },
]
const listeners = new Set()
const routes = new Map()
const disposers = []
const llmStreams = []
const preparedQueue = [
  '**Добрый день.** Это за\u0301мок (castle), а это замо\u0301к (lock). Отдельный короткий текст для голосового чтения.',
  'Второй подготовленный текст: з+амок (castle) и замо\u0301к (lock). Его читает только синтезатор.',
  'Третий подготовленный текст, который не должен дойти до синтеза после отключения режима.',
]
const expectedPrepared = preparedQueue.map((raw) => buildPreparedSpeech(raw, 'auto'))
const ctx = {
  get(name) {
    if (name !== 'llm') return undefined
    return {
      stream(options) {
        const raw = preparedQueue.shift()
        if (raw === undefined) throw new Error('unexpected extra LLM preparation call')
        let release
        const gate = new Promise((resolve) => { release = resolve })
        const entry = { options, raw, release }
        llmStreams.push(entry)
        const halfway = Math.ceil(raw.length / 2)
        return (async function* () {
          yield { type: 'text-delta', text: raw.slice(0, halfway) }
          await gate
          yield { type: 'text-delta', text: raw.slice(halfway) }
          yield { type: 'finish', reason: { kind: 'stop' } }
        })()
      },
    }
  },
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') disposers.push(disposer)
    return disposer
  },
  on(type, fn) {
    assert.equal(type, 'session/event')
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  sessionQuery: {
    async readSession(id) {
      if (id !== sessionId) throw new Error('unknown session')
      return { events: structuredClone(events) }
    },
    async observeSession() { throw new Error('not needed') },
  },
  webServer: {
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  },
}

clearOptionsCache()
apply(ctx, {
  baseUrl: 'http://127.0.0.1:50000',
  mode: 'zero_shot',
  leadSeconds: 90,
  provider: 'fake-provider',
  model: 'fake-speech-model',
  // Exercise the opt-in marked path here; the host self-test covers the
  // default stressMode: off and stripping of marks.
  stressMode: 'auto',
})
const server = http.createServer(async (req, res) => {
  try {
    const route = routes.get(new URL(req.url, 'http://127.0.0.1').pathname)
    if (!route) { res.writeHead(404); res.end(); return }
    await route.handler(req, res)
  } catch (error) {
    console.error('unhandled route test server error', error)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`

function openSse(path) {
  const abort = new AbortController()
  let reader
  let buffer = ''
  const decoder = new TextDecoder()
  const queue = []
  const waiters = []
  const push = (message) => {
    const waiter = waiters.shift()
    if (waiter !== undefined) {
      clearTimeout(waiter.timer)
      waiter.resolve(message)
    } else {
      queue.push(message)
    }
  }
  const opened = fetch(base + path, { signal: abort.signal }).then(async (response) => {
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
    reader = response.body.getReader()
    void (async () => {
      try {
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          buffer += decoder.decode(chunk.value, { stream: true })
          for (;;) {
            const end = buffer.indexOf('\n\n')
            if (end < 0) break
            const block = buffer.slice(0, end)
            buffer = buffer.slice(end + 2)
            const data = block.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n')
            if (data !== '') push(JSON.parse(data))
          }
        }
      } catch {
        // Closing the SSE fetch ends the pump.
      }
    })()
  })
  async function next(timeoutMs = 5000) {
    if (queue.length > 0) return queue.shift()
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = waiters.indexOf(waiter)
          if (index >= 0) waiters.splice(index, 1)
          reject(new Error('SSE timeout'))
        }, timeoutMs),
      }
      waiters.push(waiter)
    })
  }
  return { opened, next, close: () => abort.abort() }
}

async function verifyLiveStream(wsUrl) {
  let bytes = 0
  let frames = 0
  let sampleRate = 24000
  let done = false
  const segments = []
  const ws = new WebSocket(wsUrl)
  ws.binaryType = 'arraybuffer'
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { try { ws.close() } catch {} ; reject(new Error('TTS timeout')) }, 180000)
    ws.addEventListener('message', (event) => {
      if (typeof event.data === 'string') {
        const message = JSON.parse(event.data)
        if (message.type === 'started') sampleRate = message.sample_rate
        if (message.type === 'segment' && message.state === 'start' && typeof message.text === 'string') segments.push(message.text)
        if (message.type === 'error') { clearTimeout(timer); reject(new Error(message.message)) }
        if (message.type === 'done') { done = true; clearTimeout(timer); ws.close(); resolve() }
      } else {
        bytes += event.data.byteLength
        frames += 1
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'credit', seconds: event.data.byteLength / 2 / sampleRate }))
      }
    })
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WS error')) })
    ws.addEventListener('close', () => { if (!done) { clearTimeout(timer); reject(new Error('WS closed before done')) } })
  })
  assert.equal(done, true)
  assert.ok(bytes > 0 && frames > 0)
  return { bytes, frames, seconds: bytes / 2 / sampleRate, segments }
}

async function play(seq, headers = {}) {
  return fetch(base + '/api/dsh-voice-dialog/play', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ sessionId, seq }),
  })
}

async function prepare(seq, headers = {}) {
  return fetch(base + '/api/dsh-voice-dialog/prepare', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ sessionId, seq }),
  })
}

async function fetchSpeechText(seq, headers = {}) {
  const query = seq === undefined ? '' : `&seq=${encodeURIComponent(seq)}`
  return fetch(base + `/api/dsh-voice-dialog/speech-text?sessionId=${sessionId}${query}`, { headers })
}

async function waitFor(predicate, timeoutMs = 3000, label = 'condition') {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error(`timeout waiting for ${label}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

async function playAndVerify(seq, expectedText) {
  let lastError
  const postCountBefore = ttsPosts.length
  // The local CosyVoice deployment occasionally fails or emits a few
  // milliseconds of audio for a random seed; the product client retries too.
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    const response = await play(seq)
    assert.equal(response.status, 200)
    const payload = await response.json()
    assert.equal(payload.ok, true)
    assert.match(payload.wsUrl, /^ws:\/\/127\.0\.0\.1:50000\/ws\/longform\//)
    assert.equal(JSON.stringify(payload).includes('Первый'), false, 'play response never carries answer text')
    assert.equal(JSON.stringify(payload).includes('Второй'), false, 'play response never carries answer text')
    assert.equal(JSON.stringify(payload).includes(expectedText), false, 'play response never carries the prepared speech text either')
    try {
      const audio = await verifyLiveStream(payload.wsUrl)
      if (audio.seconds >= 0.12) {
        if (expectedText.includes('\u0301')) {
          assert.ok(audio.segments.some((segment) => segment.includes('\u0301')), 'the stress mark reached the synthesis segment')
        }
        const posted = ttsPosts.slice(postCountBefore)
        assert.ok(posted.length > 0)
        for (const entry of posted) {
          assert.equal(entry.tts_text, expectedText, 'CosyVoice receives exactly the fully prepared auxiliary text')
        }
        return { payload, audio, posted }
      }
      lastError = new Error('suspiciously short audio')
    } catch (error) {
      lastError = error
      if (String(error.message) !== 'Speech synthesis failed for this text.' && String(error.message) !== 'WS closed before done') throw error
    }
  }
  throw lastError ?? new Error('live TTS failed after retries')
}

let stream
try {
  stream = openSse(`/api/dsh-voice-dialog/events?sessionId=${sessionId}`)
  await stream.opened
  const ready = await stream.next()
  assert.equal(ready.type, 'ready')
  assert.equal(ready.last.seq, 2)
  assert.equal(ready.last.chars > 0, true)
  assert.equal(JSON.stringify(ready).includes('Первый'), false, 'SSE metadata never carries answer text')
  console.log('ok ready event', ready)

  // The old direct raw-answer path is gone: before the auxiliary text exists,
  // synthesis is refused even though a completed final answer is known.
  const unprepared = await play(2)
  assert.equal(unprepared.status, 409)
  assert.equal((await unprepared.json()).code, 'SPEECH_NOT_READY')
  const unpreparedText = await fetchSpeechText(2)
  assert.equal(unpreparedText.status, 409)
  assert.equal((await unpreparedText.json()).code, 'SPEECH_NOT_READY', 'the viewer cannot read text before preparation completes')
  const missingSeq = await fetchSpeechText()
  assert.equal(missingSeq.status, 400)
  assert.equal((await missingSeq.json()).code, 'BAD_QUERY')
  const postText = await fetch(base + `/api/dsh-voice-dialog/speech-text?sessionId=${sessionId}&seq=2`, { method: 'POST' })
  assert.equal(postText.status, 405)
  assert.equal(llmStreams.length, 0, 'ready alone must not call the language model')
  console.log('ok play before preparation is refused with SPEECH_NOT_READY')

  const prepareFirst = await prepare(2)
  assert.equal(prepareFirst.status, 200)
  assert.deepEqual(await prepareFirst.json(), { ok: true, seq: 2, state: 'preparing' })
  await waitFor(() => llmStreams.length === 1, 3000, 'first auxiliary model request')
  const firstModel = llmStreams[0]
  assert.equal(firstModel.options.provider, 'fake-provider')
  assert.equal(firstModel.options.model, 'fake-speech-model')
  assert.equal(firstModel.options.maxTokens, 32768)
  assert.equal(Object.hasOwn(firstModel.options, 'tools'), false, 'the preparation model gets no tools')
  assert.match(firstModel.options.system, /синтеза/)
  assert.match(firstModel.options.system, /U\+0301/, 'the preparation request asks for explicit CosyVoice3 stress marks')
  const firstSource = firstModel.options.messages[0].content[0].text
  assert.match(firstSource, /Первый \*\*готовый\*\* ответ/, 'preparation reads the original final ordinary text')
  assert.equal(firstModel.raw.includes('Добрый день'), true)

  // Only part of the model answer has streamed: no speech-ready, no TTS session.
  await assert.rejects(stream.next(250), /SSE timeout/)
  const partialPlay = await play(2)
  assert.equal(partialPlay.status, 409)
  assert.equal((await partialPlay.json()).code, 'SPEECH_NOT_READY')
  const partialText = await fetchSpeechText(2)
  assert.equal(partialText.status, 409)
  assert.equal((await partialText.json()).code, 'SPEECH_NOT_READY', 'partial auxiliary output is never exposed to the viewer')
  const duplicatePrepare = await prepare(2)
  assert.equal(duplicatePrepare.status, 200)
  assert.equal((await duplicatePrepare.json()).state, 'preparing')
  assert.equal(llmStreams.length, 1, 'a duplicate prepare does not start a second model request')
  assert.equal(ttsPosts.length, 0, 'CosyVoice was never called from partial model output')
  console.log('ok partial preparation -> no speech-ready, no TTS; duplicate prepare is deduplicated')

  firstModel.release()
  const firstReady = await stream.next()
  assert.equal(firstReady.type, 'speech-ready')
  assert.equal(firstReady.seq, 2)
  assert.equal(firstReady.chars, expectedPrepared[0].spokenText.length)
  assert.equal(JSON.stringify(firstReady).includes('Добрый'), false, 'speech-ready carries metadata only')
  assert.equal(JSON.stringify(firstReady).includes(expectedPrepared[0].text), false, 'the prepared text stays on the Host')

  // Opening the viewer asks for the exact text explicitly. It is the same
  // cached string handed to CosyVoice, not an SSE broadcast or a /play field.
  const firstViewerResponse = await fetchSpeechText(2)
  assert.equal(firstViewerResponse.status, 200)
  assert.match(firstViewerResponse.headers.get('cache-control') ?? '', /no-store/)
  const firstViewer = await firstViewerResponse.json()
  assert.equal(firstViewer.ok, true)
  assert.equal(firstViewer.seq, 2)
  assert.equal(firstViewer.chars, expectedPrepared[0].text.length)
  assert.equal(firstViewer.spokenChars, expectedPrepared[0].spokenText.length)
  assert.equal(firstViewer.text, expectedPrepared[0].text, 'the viewer shows the prepared text with English reference annotations')
  assert.equal(firstViewer.spokenText, expectedPrepared[0].spokenText, 'the response identifies exactly what CosyVoice receives')
  assert.ok(firstViewer.text.includes('за\u0301мок (castle)') && firstViewer.text.includes('замо\u0301к (lock)'), 'the stress marks and English originals are visible in the returned text')
  assert.equal(firstViewer.spokenText.includes('(castle)'), false)
  assert.equal(firstViewer.spokenText.includes('castle'), false, 'the English original in parentheses never reaches the spoken form')
  assert.equal(JSON.stringify(firstReady).includes(firstViewer.text), false, 'the viewer response is separate from SSE')
  const crossOriginText = await fetchSpeechText(2, { origin: 'http://evil.example' })
  assert.equal(crossOriginText.status, 403)
  console.log('ok explicit speech-text request returns the annotated prepared text and its spoken projection; partial/stale/cross-origin access refused')

  const first = await playAndVerify(2, expectedPrepared[0].spokenText)
  assert.equal(first.posted.at(-1).tts_text, expectedPrepared[0].spokenText)
  assert.notEqual(first.posted.at(-1).tts_text, speechText(events[0].data.message.content[1].text))
  assert.equal(first.posted.at(-1).tts_text.includes('**'), false, 'the prepared answer is cleaned before synthesis')
  assert.equal(first.posted.at(-1).tts_text.includes('castle'), false, 'only the annotation-free text is posted to CosyVoice')
  console.log('ok speech-ready -> play + live PCM; only the prepared text was posted', {
    sampleRate: first.payload.sampleRate, chars: first.payload.chars, ...first.audio,
  })

  const stale = await play(1)
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).code, 'STALE_MESSAGE')
  const stalePrepare = await prepare(1)
  assert.equal(stalePrepare.status, 409)
  assert.equal((await stalePrepare.json()).code, 'STALE_MESSAGE')
  console.log('ok stale seq rejected')

  const crossOrigin = await fetch(base + `/api/dsh-voice-dialog/events?sessionId=${sessionId}`, { headers: { origin: 'http://evil.example' } })
  assert.equal(crossOrigin.status, 403)
  console.log('ok cross-origin request rejected')

  // A turn that is still running must not produce an SSE final event.
  events.push({ type: 'assistant/message', seq: 4, data: { turn: 2, step: 1, message: { role: 'assistant', id: 'm2', content: [{ type: 'text', text: 'Промежуточное.' }] } } })
  await assert.rejects(stream.next(250), /SSE timeout/)
  console.log('ok intermediate assistant message is not announced')

  // A completed next turn announces metadata only. It neither starts the model
  // nor the synthesizer by itself; the client has to request preparation.
  events.push({ type: 'assistant/message', seq: 6, data: { turn: 2, step: 2, message: { role: 'assistant', id: 'm3', content: [
    { type: 'reasoning', text: 'НЕ ЧИТАТЬ' },
    { type: 'text', text: 'Второй ответ.\n\n```python\nprint("hidden")\n```\n\nСм. [сайт](https://example.com) и https://example.com/raw.' },
  ] } } })
  events.push({ type: 'turn/end', seq: 7, data: { turn: 2, reason: { kind: 'completed' } } })
  for (const listener of listeners) listener({ id: sessionId, snapshotEvents: () => events }, events.at(-1))
  const final = await stream.next()
  assert.equal(final.type, 'final')
  assert.equal(final.message.seq, 6)
  assert.equal(JSON.stringify(final).includes('Второй'), false)
  const oldViewerAfterFinal = await fetchSpeechText(2)
  assert.equal(oldViewerAfterFinal.status, 409)
  assert.equal((await oldViewerAfterFinal.json()).code, 'STALE_MESSAGE', 'the viewer cannot return the previous answer as current')
  assert.equal(llmStreams.length, 1, 'final alone must not call the model or synthesize')
  const stillOldPlay = await play(6)
  assert.equal(stillOldPlay.status, 409)
  assert.equal((await stillOldPlay.json()).code, 'SPEECH_NOT_READY')
  const prepareSecond = await prepare(6)
  assert.equal(prepareSecond.status, 200)
  assert.equal((await prepareSecond.json()).seq, 6)
  await waitFor(() => llmStreams.length === 2, 3000, 'second auxiliary model request')
  const secondSource = llmStreams[1].options.messages[0].content[0].text
  assert.match(secondSource, /Второй ответ\./)
  assert.match(secondSource, /print\("hidden"\)/, 'the preparation model may read the whole ordinary final answer, including code')
  await assert.rejects(stream.next(250), /SSE timeout/)
  assert.equal(ttsPosts.at(-1).tts_text, expectedPrepared[0].spokenText, 'no new TTS session exists for the unfinished second preparation')
  llmStreams[1].release()
  const secondReady = await stream.next()
  assert.equal(secondReady.type, 'speech-ready')
  assert.equal(secondReady.seq, 6)
  assert.equal(JSON.stringify(secondReady).includes('Второй'), false)
  const secondViewer = await fetchSpeechText(6)
  assert.equal(secondViewer.status, 200)
  const secondViewerPayload = await secondViewer.json()
  assert.equal(secondViewerPayload.text, expectedPrepared[1].text)
  assert.equal(secondViewerPayload.spokenText, expectedPrepared[1].spokenText)
  assert.equal(secondViewerPayload.spokenText.includes('castle'), false)
  assert.equal(secondViewerPayload.seq, 6)
  assert.equal((await fetchSpeechText(2)).status, 409, 'the superseded viewer text is no longer served')
  const second = await playAndVerify(6, expectedPrepared[1].spokenText)
  assert.equal(second.posted.at(-1).tts_text, expectedPrepared[1].spokenText)
  assert.equal(second.posted.at(-1).tts_text.includes('Второй ответ.'), false, 'the raw final answer is never the synthesized text')
  console.log('ok final event + second play + live PCM stream', { ...second.audio })

  // An aborted turn must not produce a final announcement.
  events.push({ type: 'assistant/message', seq: 9, data: { turn: 3, step: 1, message: { role: 'assistant', id: 'm4', content: [{ type: 'text', text: 'Отменённый ответ.' }] } } })
  events.push({ type: 'turn/end', seq: 10, data: { turn: 3, reason: { kind: 'aborted', reason: { kind: 'user' } } } })
  for (const listener of listeners) listener({ id: sessionId, snapshotEvents: () => events }, events.at(-1))
  await assert.rejects(stream.next(300), /SSE timeout/)
  console.log('ok aborted turn is not announced')

  // Disabling voice mode (closing its event stream) aborts an in-flight model
  // preparation; a late /prepare without a subscriber cannot start another one.
  events.push({ type: 'assistant/message', seq: 12, data: { turn: 4, step: 1, message: { role: 'assistant', id: 'm5', content: [{ type: 'text', text: 'Третий ответ, подготовка которого будет отменена.' }] } } })
  events.push({ type: 'turn/end', seq: 13, data: { turn: 4, reason: { kind: 'completed' } } })
  for (const listener of listeners) listener({ id: sessionId, snapshotEvents: () => events }, events.at(-1))
  const thirdFinal = await stream.next()
  assert.equal(thirdFinal.type, 'final')
  assert.equal(thirdFinal.message.seq, 12)
  const prepareThird = await prepare(12)
  assert.equal(prepareThird.status, 200)
  await waitFor(() => llmStreams.length === 3, 3000, 'third auxiliary model request')
  assert.equal(llmStreams[2].options.signal.aborted, false)
  stream.close()
  await waitFor(() => llmStreams[2].options.signal.aborted === true, 3000, 'model request abort after leaving voice mode')
  const withoutSubscriber = await prepare(12)
  assert.equal(withoutSubscriber.status, 409)
  assert.equal((await withoutSubscriber.json()).code, 'VOICE_MODE_OFF')
  console.log('ok leaving voice mode aborts pending preparation; /prepare without a subscriber is refused')

  console.log('\nALL ROUTE INTEGRATION CHECKS PASSED')
} finally {
  try { stream?.close() } catch {}
  for (const dispose of disposers.reverse()) { try { dispose() } catch {} }
  await new Promise((resolve) => server.close(resolve))
  globalThis.fetch = realFetch
}
