// Behavioral check of the browser controller with fake browser APIs.
// No rendering or screenshots: only event/stream/buffer/credit state.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const code = await readFile(new URL('./client.js', import.meta.url), 'utf8')
let captured
const instances = { ws: [], es: [], ctx: [] }
let playCount = 0
let prepareCount = 0
const wsPaths = []
const playRequests = []
const prepareRequests = []
const speechTextRequests = []
const storage = new Map()
let copiedViewerText = null
let speechTextErrorCount = 0
let gateNextSpeechText = false
let releaseSpeechTextGate = null
const viewerTextForSeq = (seq) => `Текст ответа ${seq}: браузер (browser), за\u0301мок и замо\u0301к.`

class FakeAudioContext {
  constructor() {
    this.currentTime = 0
    this.state = 'running'
    this.destination = {}
    this.closed = false
    this.nodes = new Set()
    this.createdFrames = []
    this.scheduled = []
    instances.ctx.push(this)
  }
  suspend() {
    this.state = 'suspended'
    return Promise.resolve()
  }
  resume() {
    this.state = 'running'
    for (const node of [...this.nodes]) {
      if (node.pendingEnded && !node.stopped) {
        node.pendingEnded = false
        node.onended?.()
      }
    }
    return Promise.resolve()
  }
  close() { this.closed = true; this.state = 'closed'; this.nodes.clear(); return Promise.resolve() }
  createBuffer(channels, frames, rate) {
    this.createdFrames.push(frames)
    return { duration: frames / rate, getChannelData: () => new Float32Array(frames) }
  }
  createBufferSource() {
    const ctx = this
    const node = {
      buffer: null,
      onended: null,
      timer: null,
      stopped: false,
      pendingEnded: false,
      connect() {},
      start(at = 0, offset = 0, duration = node.buffer.duration - offset) {
        ctx.scheduled.push({ at, offset, duration })
        ctx.nodes.add(node)
        node.timer = setTimeout(() => {
          if (node.stopped) return
          if (ctx.state === 'suspended') {
            node.pendingEnded = true
            return
          }
          ctx.nodes.delete(node)
          node.onended?.()
        }, 2)
      },
      stop() {
        if (node.stopped) return
        node.stopped = true
        ctx.nodes.delete(node)
        if (node.timer !== null) clearTimeout(node.timer)
      },
    }
    return node
  }
}

class FakeWebSocket {
  constructor(url) {
    this.url = url
    this.readyState = 0
    this.binaryType = 'blob'
    this.sent = []
    this.closed = false
    instances.ws.push(this)
    setTimeout(() => {
      if (this.closed) return
      this.readyState = 1
      this.onopen?.({})
      this.emitServer()
    }, 0)
  }
  send(text) { this.sent.push(JSON.parse(text)) }
  close() {
    if (this.closed) return
    this.closed = true
    this.readyState = 3
    const handler = this.onclose
    setTimeout(() => handler?.({}), 0)
  }
  message(data) { this.onmessage?.({ data }) }
  emitText(obj) { this.message(JSON.stringify(obj)) }
  emitBinary(bytes) { this.message(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) }
  emitPcmSeconds(seconds, rate = 24000, splitAtOdd = false) {
    const frames = Math.round(seconds * rate)
    const bytes = new Uint8Array(frames * 2)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i % 13 === 0) ? 1 : 0
    if (splitAtOdd) {
      this.emitBinary(bytes.subarray(0, 3))
      this.emitBinary(bytes.subarray(3))
    } else {
      this.emitBinary(bytes)
    }
  }
  emitServer() {
    this.emitText({ type: 'started', sample_rate: 24000, segments: 1 })
    const path = new URL(this.url).pathname
    if (path.includes('/hold3')) {
      this.emitPcmSeconds(3.0)
    } else if (path.includes('/hold')) {
      this.emitPcmSeconds(1.5)
    } else if (path.includes('/manual')) {
      // The test drives PCM and `done` manually for pause/seek assertions.
    } else if (path.includes('/short')) {
      this.emitPcmSeconds(0.04)
      this.emitText({ type: 'done' })
    } else if (path.includes('/partial')) {
      // Enough audio to start playing, then the server fails mid-stream.
      this.emitPcmSeconds(6.0)
      setTimeout(() => {
        if (!this.closed) this.emitText({ type: 'error', message: 'Speech synthesis failed for this text.' })
      }, 15)
    } else if (path.includes('/error')) {
      this.emitText({ type: 'error', message: 'Speech synthesis failed for this text.' })
    } else {
      this.emitPcmSeconds(1.5, 24000, true)
      this.emitPcmSeconds(0.3)
      this.emitText({ type: 'done' })
    }
  }
}

class FakeEventSource {
  constructor(url) {
    this.url = url
    this.closed = false
    instances.es.push(this)
  }
  close() { this.closed = true }
  deliver(payload) { this.onmessage?.({ data: JSON.stringify(payload) }) }
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
  useState(initial) { return [initial, () => {}] },
  useRef(initial) { return { current: initial } },
  useLayoutEffect() {},
  useEffect() {},
  useSyncExternalStore(storeGet, getSnapshot) { return getSnapshot() },
}

const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  AbortController, AbortSignal,
  Uint8Array, DataView, ArrayBuffer, Math, JSON, Number, Promise, Error, Set, Map,
  fetch: async (url, init = {}) => {
    if (String(url).endsWith('/api/dsh-voice-dialog/prepare')) {
      prepareCount += 1
      const body = JSON.parse(init.body)
      assert.equal(body.sessionId, 'sess-1')
      prepareRequests.push(body)
      return { ok: true, status: 200, json: async () => ({ ok: true, seq: body.seq, state: 'preparing' }) }
    }
    if (String(url).endsWith('/api/dsh-voice-dialog/play')) {
      playCount += 1
      const body = JSON.parse(init.body)
      assert.equal(body.sessionId, 'sess-1')
      playRequests.push(body)
      const wsPath = wsPaths.shift()
      assert.ok(wsPath, `unexpected play request #${playCount} for seq ${body.seq}`)
      const chars = body.seq >= 30 ? 150 : 40
      return { ok: true, status: 200, json: async () => ({ ok: true, wsUrl: `ws://tts.test${wsPath}`, sampleRate: 24000, chars, segments: 1 }) }
    }
    if (String(url).startsWith('/api/dsh-voice-dialog/speech-text?')) {
      const parsed = new URL(String(url), 'http://voice.test')
      const seq = Number(parsed.searchParams.get('seq'))
      speechTextRequests.push({ sessionId: parsed.searchParams.get('sessionId'), seq })
      if (gateNextSpeechText) {
        gateNextSpeechText = false
        await new Promise((resolve) => { releaseSpeechTextGate = resolve })
      }
      if (speechTextErrorCount > 0) {
        speechTextErrorCount -= 1
        throw new Error('viewer network failure')
      }
      const text = viewerTextForSeq(seq)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          seq,
          chars: text.length,
          spokenChars: text.replace(' (browser)', '').length,
          text,
          spokenText: text.replace(' (browser)', ''),
        }),
      }
    }
    throw new Error('unexpected fetch ' + url)
  },
  AudioContext: FakeAudioContext,
  WebSocket: FakeWebSocket,
  EventSource: FakeEventSource,
  localStorage: {
    getItem: (key) => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
  },
  navigator: {
    clipboard: {
      writeText: async (text) => { copiedViewerText = text },
    },
  },
}
sandbox.__ModuleLoader__ = { load(module) { captured = module } }
sandbox.window = sandbox
vm.createContext(sandbox)
vm.runInContext(code, sandbox, { filename: 'client.js' })
assert.equal(captured.id, '@local/dsh-voice-dialog')
const plugin = captured.factory((name) => { assert.equal(name, 'react'); return React })
assert.equal(plugin.inject.join(','), 'slots,locale')

const registered = new Map()
const disposers = []
const ctx = {
  locale: { register() { return () => {} } },
  effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d },
  slots: {
    inject(_name, callback) { return callback() },
    register(def, component) { registered.set(def.id, { def, component }); return () => {} },
  },
}
plugin.apply(ctx)
assert.equal(registered.has('voice-dialog'), true)
assert.equal(registered.has('voice-dialog-notice'), true)
const buttonProps = registered.get('voice-dialog').component({ sessionId: 'sess-1', t: (k) => k })
const controller = buttonProps.props.controller
const noticeProps = registered.get('voice-dialog-notice').component({ sessionId: 'sess-1', t: (k) => k })
assert.equal(controller, noticeProps.props.controller)

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitFor(predicate, timeout = 3000, label = 'condition') {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${label}; state=${JSON.stringify(controller.getSnapshot())}`)
    await wait(5)
  }
}

async function waitPreparing(seq, expectedPrepareCount, label = `prepare request for seq ${seq}`) {
  await waitFor(() => prepareCount === expectedPrepareCount && prepareRequests.at(-1)?.seq === seq
    && controller.getSnapshot().phase === 'preparing' && controller.getSnapshot().playbackSeq === seq, 2000, label)
}

controller.toggle('sess-1')
assert.equal(controller.getSnapshot().enabled, true)
assert.equal(controller.getSnapshot().phase, 'connecting')
assert.equal(instances.ctx.length, 1)
const audio = instances.ctx[0]
const es = instances.es[0]
es.onopen?.({})
assert.equal(controller.getSnapshot().phase, 'waiting')
es.onerror?.({})
assert.equal(controller.getSnapshot().notice.code, 'EVENTS_UNAVAILABLE')
es.onopen?.({})
assert.equal(controller.getSnapshot().notice, null)
es.deliver({ type: 'ready', readError: true })
assert.equal(controller.getSnapshot().notice.code, 'SESSION_READ_FAILED')
assert.equal(controller.getSnapshot().phase, 'waiting')

// Initial ready only asks for the separate spoken text. No synthesis request
// may exist until the Host sends speech-ready for the complete prepared text.
wsPaths.push('/ok')
es.deliver({ type: 'ready', last: { seq: 2, turn: 1, step: 1, chars: 40 } })
await waitPreparing(2, 1, 'initial ready requests text preparation')
assert.equal(playCount, 0, 'ready alone must never start synthesis')
assert.equal(instances.ws.length, 0)
es.deliver({ type: 'speech-ready', seq: 1, chars: 40 })
await wait(30)
assert.equal(playCount, 0, 'speech-ready for a stale seq is ignored')
es.deliver({ type: 'speech-ready', seq: 2, chars: 39 })
await waitFor(() => playCount === 1 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 2, 3000, 'first stream finished')
assert.equal(instances.ws.length, 1)
assert.equal(instances.ws[0].closed, true)
const goodFrames = audio.createdFrames.reduce((sum, n) => sum + n, 0)
assert.equal(goodFrames, 43200, 'a PCM16 sample split across WebSocket frames stays aligned')
const credits = instances.ws[0].sent.filter((m) => m.type === 'credit')
assert.ok(credits.length >= 1, 'credits were sent after playback ended')
const totalCredit = credits.reduce((sum, m) => sum + m.seconds, 0)
assert.ok(Math.abs(totalCredit - 1.8) < 0.02, `expected ~1.8 s credited, got ${totalCredit}`)
console.log('ok ready -> prepare -> speech-ready -> one stream -> played and credited', totalCredit)

function renderForTest(node) {
  if (Array.isArray(node)) return node.map(renderForTest)
  if (node === null || typeof node !== 'object') return node
  if (typeof node.type === 'function') return renderForTest(node.type(node.props || {}))
  const children = node.props?.children
  return {
    ...node,
    props: {
      ...(node.props || {}),
      children: Array.isArray(children) ? children.map(renderForTest) : children === undefined ? children : renderForTest(children),
    },
  }
}

function collectRendered(node, out = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRendered(item, out)
    return out
  }
  if (node === null || node === undefined || typeof node !== 'object') return out
  out.push(node)
  const children = node.props?.children
  if (Array.isArray(children)) for (const child of children) collectRendered(child, out)
  else if (children !== null && children !== undefined) collectRendered(children, out)
  return out
}

function gatherText(node) {
  if (Array.isArray(node)) return node.map(gatherText).join('')
  if (typeof node === 'string') return node
  if (node === null || node === undefined || typeof node !== 'object') return ''
  return gatherText(node.props?.children)
}

const tUi = (key) => key === 'elapsedTime' ? '{current} / {total}' : key
const finishedNotice = renderForTest(registered.get('voice-dialog-notice').component({ sessionId: 'sess-1', t: tUi }))
const finishedNodes = collectRendered(finishedNotice)
const finishedProgress = controller.getSnapshot().progress
assert.equal(controller.getSnapshot().phase, 'finished')
assert.equal(finishedProgress.duration, 1.8, 'the exact duration is known after done')
assert.equal(finishedProgress.position, 1.8)
assert.equal(finishedProgress.approximate, false)
const finishedSlider = finishedNodes.find((node) => node.props?.['data-dsh-voice-progress'] !== undefined)
const finishedPrimary = finishedNodes.find((node) => node.props?.['data-dsh-voice-playback'] !== undefined)
const finishedStop = finishedNodes.find((node) => node.props?.['data-dsh-voice-stop'] !== undefined)
assert.ok(finishedSlider, 'finished playback keeps the progress slider visible')
assert.ok(finishedPrimary, 'finished playback keeps the replay control visible')
assert.ok(finishedStop, 'the player exposes an explicit way to leave voice mode')
assert.equal(finishedPrimary.props['aria-label'], 'replay')
assert.equal(finishedStop.props['aria-label'], 'stopVoice')
assert.equal(finishedSlider.props.max, 1.8)
assert.equal(finishedSlider.props.value, 1.8)
assert.equal(finishedSlider.props['aria-valuetext'], '0:01 / 0:01')
assert.equal(finishedSlider.props.style['--dsh-voice-progress'], '100%')
assert.equal(finishedNodes.some((node) => node.props?.['aria-live'] === 'polite'), false, 'the player must not duplicate the single live status')
assert.equal(finishedNodes.some((node) => node.props?.['data-dsh-voice-replay'] !== undefined), false, 'finished playback has one clear replay action')
assert.ok(finishedNodes.find((node) => node.props?.['data-dsh-voice-text-open'] !== undefined), 'prepared text exposes a separate-window trigger')
assert.equal(finishedNodes.some((node) => node.props?.['data-dsh-voice-text-dialog'] !== undefined), false, 'the text window is closed until requested')
assert.equal(speechTextRequests.length, 0, 'prepared text is not downloaded until the viewer is opened')

// The separate window shows the exact synthesized string on demand. Only its
// highlighted spans are presentational; gathering their text returns every
// original character, combining accent included. Copy uses that same string.
const viewerNoticeProps = { sessionId: 'sess-1', t: tUi }
const renderNotice = (extra = {}) => renderForTest(registered.get('voice-dialog-notice').component({ ...viewerNoticeProps, ...extra }))
controller.openText('sess-1')
await waitFor(() => controller.getSnapshot().textView.status === 'ready', 1000, 'viewer text loaded')
assert.deepEqual(speechTextRequests, [{ sessionId: 'sess-1', seq: 2 }])
let textView = controller.getSnapshot().textView
assert.equal(textView.open, true)
assert.equal(textView.seq, 2)
assert.equal(textView.text, viewerTextForSeq(2), 'the viewer uses the fetched prepared text verbatim')
assert.equal(textView.chars, viewerTextForSeq(2).length)
assert.equal(textView.marks, 2, 'combining acute marks are counted for the legend')
assert.equal(playCount, 1, 'opening the viewer never starts another synthesis')
let viewerNodes = collectRendered(renderNotice())
let dialogNode = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-dialog'] !== undefined)
assert.ok(dialogNode, 'the viewer renders a dialog')
assert.equal(dialogNode.props.role, 'dialog')
assert.equal(dialogNode.props['aria-modal'], 'true')
assert.equal(dialogNode.props['aria-labelledby'], 'dsh-voice-text-title')
let paperNode = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-paper'] !== undefined)
assert.ok(paperNode, 'the viewer renders the synthesis text')
assert.equal(gatherText(paperNode.props.children), viewerTextForSeq(2), 'highlighting changes presentation only, never the synthesized text')
let marks = collectRendered(paperNode.props.children).filter((node) => typeof node.props?.className === 'string' && node.props.className.includes('dsh-voice-text-mark'))
assert.equal(marks.length, 2)
assert.deepEqual(marks.map(gatherText), ['а\u0301', 'о\u0301'])
const annotations = collectRendered(paperNode.props.children).filter((node) => typeof node.props?.className === 'string' && node.props.className.includes('dsh-voice-text-annotation'))
assert.equal(annotations.length, 1, 'the parenthesized English original is marked as a non-spoken annotation')
assert.equal(gatherText(annotations[0]), '(browser)')
assert.equal(annotations[0].props.title, 'textAnnotationHint')
assert.equal(viewerNodes.some((node) => node.props?.['data-dsh-voice-text-copy'] !== undefined), true, 'the window offers copying the exact text')
assert.equal(viewerNodes.some((node) => node.props?.['data-dsh-voice-text-close'] !== undefined), true, 'the window has an explicit close control')
const copyStatusNode = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-copy-status'] !== undefined)
assert.ok(copyStatusNode, 'copy feedback has its own live region')
assert.equal(copyStatusNode.props.role, 'status')
assert.equal(copyStatusNode.props['aria-live'], 'polite')
const copyButton = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-copy'] !== undefined)
copyButton.props.onClick()
await wait(5)
assert.equal(copiedViewerText, viewerTextForSeq(2), 'Copy writes the exact text including U+0301')
controller.openText('sess-1')
await wait(20)
assert.equal(speechTextRequests.length, 1, 'requesting the already-open viewer does not duplicate the fetch')

let portalCalls = 0
function TestDocumentPortal({ children }) { return children }
viewerNodes = collectRendered(renderNotice({ useDocumentPortal: () => { portalCalls += 1; return TestDocumentPortal } }))
assert.equal(portalCalls, 1, 'the window uses the host document portal hook')
assert.ok(viewerNodes.find((node) => node.props?.['data-dsh-voice-text-dialog'] !== undefined), 'the portaled window still renders the dialog')

const closeButton = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-close'] !== undefined)
closeButton.props.onClick()
textView = controller.getSnapshot().textView
assert.equal(textView.open, false)
assert.equal(textView.text, '', 'closing the window drops its text from client state')
assert.equal(collectRendered(renderNotice()).some((node) => node.props?.['data-dsh-voice-text-dialog'] !== undefined), false)

// A viewer request that fails can be repeated from the window.
speechTextErrorCount = 1
controller.openText('sess-1')
await waitFor(() => controller.getSnapshot().textView.status === 'error', 1000, 'viewer network failure surfaced')
textView = controller.getSnapshot().textView
assert.equal(textView.errorCode, 'SPEECH_TEXT_FAILED')
assert.equal(textView.text, '')
viewerNodes = collectRendered(renderNotice())
assert.ok(viewerNodes.find((node) => node.props?.['data-dsh-voice-text-error'] !== undefined), 'the open window shows its own load error')
const retryTextButton = viewerNodes.find((node) => node.props?.['data-dsh-voice-text-retry'] !== undefined)
assert.ok(retryTextButton)
retryTextButton.props.onClick()
await waitFor(() => controller.getSnapshot().textView.status === 'ready', 1000, 'viewer retry loaded the text')
assert.equal(controller.getSnapshot().textView.text, viewerTextForSeq(2))
assert.equal(speechTextRequests.length, 3)
assert.equal(playCount, 1, 'viewer retries never resynthesize')
controller.closeText()

// Replay and scrubbing use the cached PCM: no second synthesis request or WebSocket.
controller.replay('sess-1')
assert.equal(controller.getSnapshot().phase, 'playing')
assert.ok(controller.getSnapshot().progress.position < 0.05)
assert.equal(playCount, 1, 'replay does not call /play again')
const playingNotice = renderForTest(registered.get('voice-dialog-notice').component({ sessionId: 'sess-1', t: tUi }))
const playingNodes = collectRendered(playingNotice)
assert.equal(playingNodes.find((node) => node.props?.['data-dsh-voice-playback'] !== undefined).props['aria-label'], 'pause')
assert.ok(playingNodes.find((node) => node.props?.['data-dsh-voice-replay'] !== undefined), 'restart is available while reading')
await waitFor(() => controller.getSnapshot().phase === 'finished', 1500, 'replay from cached PCM finished')
assert.equal(instances.ws.length, 1, 'replay opens no new WebSocket')
const creditsAfterReplay = instances.ws[0].sent.filter((m) => m.type === 'credit').reduce((sum, m) => sum + m.seconds, 0)
assert.ok(Math.abs(creditsAfterReplay - 1.8) < 0.02, `replay must not credit the same audio twice (got ${creditsAfterReplay})`)

const scheduledBeforeSeek = audio.scheduled.length
controller.seek('sess-1', 0.9)
assert.equal(controller.getSnapshot().phase, 'playing')
assert.ok(Math.abs(controller.getSnapshot().progress.position - 0.9) < 0.02, 'seek moves the playhead immediately')
await waitFor(() => controller.getSnapshot().phase === 'finished', 1500, 'seeked playback finished')
assert.equal(playCount, 1, 'seek does not synthesize the text again')
const seekParts = audio.scheduled.slice(scheduledBeforeSeek)
assert.ok(seekParts.length >= 2, 'seek schedules the remainder of the cached chunks')
assert.ok(Math.abs(seekParts[0].offset - 0.9) < 0.01, 'seek starts at the selected offset inside a chunk')
assert.ok(Math.abs(seekParts.reduce((sum, part) => sum + part.duration, 0) - 0.9) < 0.02, 'seek schedules only audio after the target')
console.log('ok progress -> replay and seek from cached PCM without a second synthesis or duplicate credit')

// A duplicate ready or speech-ready for the same answer must not replay it.
es.deliver({ type: 'ready', last: { seq: 2, turn: 1, step: 1, chars: 40 } })
es.deliver({ type: 'speech-ready', seq: 2, chars: 39 })
await wait(50)
assert.equal(playCount, 1)
assert.equal(prepareCount, 1)

// The player buffers 2.5 s before starting, unless the whole short answer is done.
gateNextSpeechText = true
controller.openText('sess-1')
await waitFor(() => typeof releaseSpeechTextGate === 'function', 1000, 'viewer request held open')
assert.equal(controller.getSnapshot().textView.status, 'loading')
wsPaths.push('/hold')
es.deliver({ type: 'final', message: { seq: 4, turn: 2, step: 1, chars: 40 } })
await waitPreparing(4, 2, 'seq 4 requested preparation')
assert.equal(playCount, 1, 'final alone does not start synthesis')
assert.equal(controller.getSnapshot().textView.open, true, 'the window stays open for the new answer')
assert.equal(controller.getSnapshot().textView.status, 'preparing')
assert.equal(controller.getSnapshot().textView.text, '', 'the previous answer text disappears immediately')
releaseSpeechTextGate()
await wait(30)
assert.equal(controller.getSnapshot().textView.status, 'preparing')
assert.equal(controller.getSnapshot().textView.text, '', 'a late response for the superseded text is ignored')
es.deliver({ type: 'speech-ready', seq: 4, chars: 41 })
await waitFor(() => playCount === 2 && instances.ws.length === 2, 1500, 'hold stream created')
await waitFor(() => controller.getSnapshot().textView.status === 'ready' && controller.getSnapshot().textView.seq === 4, 1500, 'viewer loaded the new answer')
assert.equal(controller.getSnapshot().textView.text, viewerTextForSeq(4))
controller.closeText()
const held = instances.ws[1]
await wait(40)
assert.equal(controller.getSnapshot().phase, 'loading', 'must not start with only 1.5 s buffered')
const scheduledBefore = audio.scheduled.length
held.emitPcmSeconds(1.0)
await waitFor(() => controller.getSnapshot().phase === 'playing', 1500, '2.5 s buffered')
assert.ok(audio.scheduled.length > scheduledBefore)
held.emitText({ type: 'done' })
await waitFor(() => controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 4, 1500, 'held stream finished')
console.log('ok 2.5 s start buffer; short reply starts on done')

// After playback starves, wait for the re-buffer target instead of scheduling
// tiny fragments with a 60 ms gap; one early underrun raises the next target.
wsPaths.push('/hold3')
es.deliver({ type: 'final', message: { seq: 6, turn: 3, step: 1, chars: 40 } })
await waitPreparing(6, 3)
es.deliver({ type: 'speech-ready', seq: 6, chars: 41 })
await waitFor(() => playCount === 3 && instances.ws.length === 3, 1500, 'long-buffer stream created')
const starving = instances.ws[2]
await waitFor(() => controller.getSnapshot().phase === 'playing', 1500, 'long-buffer playback')
audio.currentTime = 10 // 10 s elapsed without another frame: the 3 s buffer is empty.
await waitFor(() => controller.getSnapshot().phase === 'buffering', 1500, 'underrun detected')
assert.equal(starving.sent.filter((m) => m.type === 'underrun').length, 1)
const scheduledAtUnderrun = audio.scheduled.length
starving.emitPcmSeconds(1.0)
await wait(50)
assert.equal(controller.getSnapshot().phase, 'buffering')
assert.equal(audio.scheduled.length, scheduledAtUnderrun, 'must wait for the re-buffer target')
starving.emitPcmSeconds(2.0)
await waitFor(() => controller.getSnapshot().phase === 'playing', 1500, 're-buffered playback')
assert.ok(audio.scheduled.length >= scheduledAtUnderrun + 2)
starving.emitText({ type: 'done' })
await waitFor(() => controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 6, 1500, 'starving stream finished')
assert.equal(storage.get('dsh_voice_dialog_buffer_mode'), 'smooth', 'the adaptive mode is remembered')
console.log('ok underrun -> buffering -> resumes only after the target is buffered')

// The early underrun made the next answer use the 5 s smooth start buffer.
wsPaths.push('/hold3')
es.deliver({ type: 'final', message: { seq: 8, turn: 4, step: 1, chars: 40 } })
await waitPreparing(8, 4)
es.deliver({ type: 'speech-ready', seq: 8, chars: 41 })
await waitFor(() => playCount === 4 && instances.ws.length === 4, 1500, 'smooth-buffer stream created')
const smooth = instances.ws[3]
await wait(40)
assert.equal(controller.getSnapshot().phase, 'loading', '3 s is below the 5 s smooth target')
const beforeSmoothChunk = audio.scheduled.length
smooth.emitPcmSeconds(2.0)
await waitFor(() => controller.getSnapshot().phase === 'playing', 1500, '5 s buffered')
assert.ok(audio.scheduled.length > beforeSmoothChunk)
smooth.emitText({ type: 'done' })
await waitFor(() => controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 8, 1500, 'smooth stream finished')
console.log('ok early underrun -> next answer uses the 5 s smooth buffer')

// A mid-stream server error after audible playback is reported, never auto-retried:
// the same final text must not be posted to synthesis again or replayed from the start.
const scheduledBeforePartial = audio.scheduled.length
wsPaths.push('/partial')
es.deliver({ type: 'final', message: { seq: 10, turn: 5, step: 1, chars: 40 } })
await waitPreparing(10, 5)
es.deliver({ type: 'speech-ready', seq: 10, chars: 41 })
await waitFor(() => playCount === 5 && instances.ws.length === 5, 1500, 'partial stream created')
await waitFor(() => controller.getSnapshot().phase === 'error', 1500, 'partial stream error')
assert.equal(controller.getSnapshot().notice.code, 'TTS_STREAM_ERROR')
assert.ok(audio.scheduled.length > scheduledBeforePartial, 'the failing attempt had already started playing')
assert.equal(playRequests.filter((r) => r.seq === 10).length, 1, 'seq 10 was synthesized exactly once')
await wait(500)
assert.equal(playCount, 5, 'no automatic second synthesis request')
assert.equal(instances.ws.length, 5, 'no automatic second WebSocket')
console.log('ok mid-stream error stops once -> no automatic text replay')

// Stopping releases the socket, EventSource and AudioContext; no timers revive playback.
wsPaths.push('/hold3')
es.deliver({ type: 'final', message: { seq: 12, turn: 6, step: 1, chars: 40 } })
await waitPreparing(12, 6)
es.deliver({ type: 'speech-ready', seq: 12, chars: 41 })
await waitFor(() => playCount === 6 && instances.ws.length === 6, 1500, 'stoppable stream created')
await wait(30)
controller.toggle('sess-1')
assert.equal(controller.getSnapshot().enabled, false)
assert.equal(controller.getSnapshot().phase, 'off')
assert.equal(instances.ws[5].closed, true)
assert.equal(instances.ctx[0].closed, true)
assert.equal(instances.es[0].closed, true)
await wait(500)
assert.equal(playCount, 6, 'no retry or fetch after stopping')
assert.equal(instances.ws.length, 6, 'no new socket after stopping')
console.log('ok stop releases socket, event stream and audio context')

// An error stream is not retried automatically; the explicit Retry action recovers.
controller.toggle('sess-1')
assert.equal(instances.es.length, 2)
const es2 = instances.es[1]
es2.onopen?.({})
wsPaths.push('/error')
es2.deliver({ type: 'final', message: { seq: 14, turn: 7, step: 1, chars: 40 } })
await waitPreparing(14, 7)
assert.equal(playCount, 6, 'a new activation again waits for speech-ready')
es2.deliver({ type: 'speech-ready', seq: 14, chars: 41 })
await waitFor(() => playCount === 7 && controller.getSnapshot().phase === 'error', 2000, 'single error attempt')
assert.equal(controller.getSnapshot().notice.code, 'TTS_STREAM_ERROR')
await wait(400)
assert.equal(playCount, 7, 'server error is not retried automatically')
wsPaths.push('/ok')
controller.retry('sess-1')
await waitFor(() => playCount === 8 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 14, 2000, 'manual retry success')
assert.equal(controller.getSnapshot().notice, null)
console.log('ok error -> no auto retry -> explicit Retry action recovers')

// A near-empty random-seed result is surfaced once, not silently played and not retried.
wsPaths.push('/short')
es2.deliver({ type: 'final', message: { seq: 16, turn: 8, step: 1, chars: 40 } })
await waitPreparing(16, 8)
es2.deliver({ type: 'speech-ready', seq: 16, chars: 41 })
await waitFor(() => playCount === 9 && controller.getSnapshot().phase === 'error', 2000, 'short stream reported')
assert.equal(controller.getSnapshot().notice.code, 'TTS_SHORT_AUDIO')
await wait(400)
assert.equal(playCount, 9, 'incomplete audio is not retried automatically')
assert.equal(instances.ws.length, 9)
console.log('ok incomplete audio -> reported once -> no automatic retry')

// If the auxiliary model cannot produce the spoken text, nothing is synthesized
// and the original answer is never used as a fallback. Retry prepares again.
es2.deliver({ type: 'final', message: { seq: 18, turn: 9, step: 1, chars: 40 } })
await waitPreparing(18, 9)
assert.equal(playCount, 9, 'no synthesis request while speech text is being prepared')
es2.deliver({ type: 'speech-prepare-error', seq: 18, code: 'SPEECH_PREPARE_FAILED' })
await waitFor(() => controller.getSnapshot().phase === 'error', 1500, 'preparation failure shown')
assert.equal(controller.getSnapshot().notice.code, 'SPEECH_PREPARE_FAILED')
assert.equal(playCount, 9, 'preparation failure never falls back to raw-answer synthesis')
assert.equal(instances.ws.length, 9)
await wait(100)
assert.equal(playCount, 9, 'preparation failure is not auto-retried')
controller.retry('sess-1')
await waitPreparing(18, 10, 'explicit retry requests preparation again')
assert.equal(playCount, 9, 'retrying preparation does not call synthesis directly')
wsPaths.push('/ok')
es2.deliver({ type: 'speech-ready', seq: 18, chars: 41 })
await waitFor(() => playCount === 10 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 18, 2000, 'retried preparation plays')
console.log('ok preparation error -> no synthesis/fallback -> Retry prepares again -> speech-ready plays')

// A newer final answer supersedes the in-flight preparation. A late
// speech-ready or error for the old seq must not touch the new one.
es2.deliver({ type: 'final', message: { seq: 20, turn: 10, step: 1, chars: 40 } })
await waitPreparing(20, 11)
es2.deliver({ type: 'final', message: { seq: 22, turn: 11, step: 1, chars: 40 } })
await waitPreparing(22, 12)
es2.deliver({ type: 'speech-ready', seq: 20, chars: 41 })
await wait(30)
assert.equal(playCount, 10, 'late speech-ready from superseded preparation is ignored')
es2.deliver({ type: 'speech-prepare-error', seq: 20, code: 'SPEECH_PREPARE_FAILED' })
assert.equal(controller.getSnapshot().phase, 'preparing', 'late old error must not replace the newer preparation')
assert.equal(controller.getSnapshot().playbackSeq, 22)
wsPaths.push('/ok')
es2.deliver({ type: 'speech-ready', seq: 22, chars: 41 })
await waitFor(() => playCount === 11 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 22, 2000, 'newest preparation plays')
console.log('ok newer final supersedes old preparation; late old events ignored')

// A newer final answer also cancels audio that has already begun to play and
// waits for its own complete prepared text.
es2.deliver({ type: 'final', message: { seq: 24, turn: 12, step: 1, chars: 40 } })
await waitPreparing(24, 13)
wsPaths.push('/hold3')
es2.deliver({ type: 'speech-ready', seq: 24, chars: 41 })
await waitFor(() => playCount === 12 && instances.ws.length === 12, 2000, 'older playback started')
es2.deliver({ type: 'final', message: { seq: 26, turn: 13, step: 1, chars: 40 } })
await waitPreparing(26, 14, 'new final cancels playback and requests preparation')
await waitFor(() => instances.ws[11].closed === true, 1500, 'previous TTS stream closed')
es2.deliver({ type: 'speech-ready', seq: 24, chars: 41 })
await wait(30)
assert.equal(playCount, 12, 'old prepared text cannot restart playback after a newer final')
wsPaths.push('/ok')
es2.deliver({ type: 'speech-ready', seq: 26, chars: 41 })
await waitFor(() => playCount === 13 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 26, 2000, 'new final plays only its own text')
console.log('ok newer final cancels old audio and waits for the new speech-ready')

// An EventSource reconnect during preparation re-requests the still-current
// text; it does not synthesize without speech-ready or trigger TTS retries.
es2.deliver({ type: 'final', message: { seq: 28, turn: 14, step: 1, chars: 40 } })
await waitPreparing(28, 15)
es2.onerror?.({})
assert.equal(controller.getSnapshot().notice, null, 'preparing survives a transient event-stream error quietly')
es2.onopen?.({})
await waitFor(() => prepareCount === 16 && prepareRequests.at(-1)?.seq === 28, 2000, 'reconnect re-requests preparation')
assert.equal(playCount, 13)
wsPaths.push('/ok')
es2.deliver({ type: 'speech-ready', seq: 28, chars: 41 })
await waitFor(() => playCount === 14 && controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 28, 2000, 'reconnected preparation plays')
console.log('ok reconnect during preparation re-requests text; synthesis still waits for speech-ready')

// Pause freezes planned sources; seeking while paused keeps the pause; resume
// continues from the new position. A forward seek credits the skipped budget
// once so the live synthesis can catch up, and replay never credits it again.
const audio2 = instances.ctx[1]
const wsBeforePause = instances.ws.length
const playsBeforePause = playCount
wsPaths.push('/manual')
es2.deliver({ type: 'final', message: { seq: 30, turn: 15, step: 1, chars: 150 } })
await waitPreparing(30, 17)
es2.deliver({ type: 'speech-ready', seq: 30, chars: 150 })
await waitFor(() => playCount === playsBeforePause + 1 && instances.ws.length === wsBeforePause + 1, 1500, 'manual stream created')
const live = instances.ws.at(-1)
live.emitPcmSeconds(6.0)
assert.equal(controller.getSnapshot().phase, 'playing', '6 s of audio is enough to start')
assert.ok(controller.getSnapshot().progress.duration >= 6)
assert.equal(controller.getSnapshot().progress.approximate, true, 'duration is approximate while synthesis is in progress')
controller.togglePause('sess-1')
assert.equal(controller.getSnapshot().phase, 'paused')
assert.equal(audio2.state, 'suspended', 'pause suspends the AudioContext clock and its scheduled sources')
live.emitPcmSeconds(4.0)
live.emitText({ type: 'done' })
await wait(20)
assert.equal(controller.getSnapshot().phase, 'paused', 'done does not end a paused player')
assert.equal(controller.getSnapshot().progress.duration, 10, 'done replaces the estimate with the exact duration')
assert.ok(controller.getSnapshot().progress.position < 0.05, 'the playhead stays frozen while paused')

const scheduledBeforePausedSeek = audio2.scheduled.length
controller.seek('sess-1', 6.5)
assert.equal(controller.getSnapshot().phase, 'paused', 'seeking while paused keeps the player paused')
assert.equal(controller.getSnapshot().progress.position, 6.5)
assert.equal(controller.getSnapshot().progress.duration, 10)
assert.equal(audio2.scheduled.length, scheduledBeforePausedSeek, 'no source is started while paused')
controller.togglePause('sess-1')
assert.equal(controller.getSnapshot().phase, 'playing')
await waitFor(() => controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 30, 1500, 'seeked live playback finished')
const pausedSeekParts = audio2.scheduled.slice(scheduledBeforePausedSeek)
assert.equal(pausedSeekParts.length, 1)
assert.ok(Math.abs(pausedSeekParts[0].offset - 0.5) < 0.01)
assert.ok(Math.abs(pausedSeekParts[0].duration - 3.5) < 0.02)
const liveCreditTotal = live.sent.filter((m) => m.type === 'credit').reduce((sum, m) => sum + m.seconds, 0)
assert.ok(Math.abs(liveCreditTotal - 10) < 0.02, `forward seek advances synthesis credit exactly once (got ${liveCreditTotal})`)
controller.replay('sess-1')
assert.equal(controller.getSnapshot().phase, 'playing')
await waitFor(() => controller.getSnapshot().phase === 'finished', 1500, 'replayed live stream from cache')
assert.equal(playCount, playsBeforePause + 1, 'replay after a streamed answer uses cached PCM')
const liveCreditAfterReplay = live.sent.filter((m) => m.type === 'credit').reduce((sum, m) => sum + m.seconds, 0)
assert.ok(Math.abs(liveCreditAfterReplay - 10) < 0.02, 'replay after streaming adds no duplicate credit')
console.log('ok pause freezes playback; paused seek and resume start at the target; replay of cached long-form audio')

// A forward seek into audio CosyVoice has not synthesized yet waits on the
// same stream, discards frames before the target, then starts at the target
// once the usual start buffer from that point has arrived.
const preparesBeforeForwardSeek = prepareCount
const playsBeforeForwardSeek = playCount
const wsBeforeForwardSeek = instances.ws.length
wsPaths.push('/manual')
es2.deliver({ type: 'final', message: { seq: 32, turn: 16, step: 1, chars: 150 } })
await waitPreparing(32, preparesBeforeForwardSeek + 1)
es2.deliver({ type: 'speech-ready', seq: 32, chars: 150 })
await waitFor(() => playCount === playsBeforeForwardSeek + 1 && instances.ws.length === wsBeforeForwardSeek + 1, 1500, 'forward-seek stream created')
const liveForward = instances.ws.at(-1)
liveForward.emitPcmSeconds(6.0)
assert.equal(controller.getSnapshot().phase, 'playing')
assert.ok(controller.getSnapshot().progress.duration > 6, 'the char-based estimate covers audio not synthesized yet')
controller.seek('sess-1', 8)
assert.equal(controller.getSnapshot().phase, 'buffering', 'a target beyond synthesized audio waits for the stream')
assert.equal(controller.getSnapshot().progress.position, 8)
assert.equal(controller.getSnapshot().progress.buffered, 6)
liveForward.emitPcmSeconds(1.0)
liveForward.emitPcmSeconds(1.0)
assert.equal(controller.getSnapshot().phase, 'buffering', 'frames wholly before the target are discarded')
liveForward.emitPcmSeconds(1.0)
assert.equal(controller.getSnapshot().phase, 'buffering', 'only audio from the target counts toward its start buffer')
assert.ok(controller.getSnapshot().progress.buffered >= 9)
liveForward.emitPcmSeconds(1.5)
assert.equal(controller.getSnapshot().phase, 'playing', '2.5 s from the target starts playback')
assert.equal(controller.getSnapshot().progress.position, 8)
liveForward.emitText({ type: 'done' })
await waitFor(() => controller.getSnapshot().phase === 'finished' && controller.getSnapshot().playbackSeq === 32, 1500, 'forward-seeked live playback finished')
assert.equal(controller.getSnapshot().progress.duration, 10.5)
assert.equal(controller.getSnapshot().progress.position, 10.5)
assert.equal(playCount, playsBeforeForwardSeek + 1, 'forward seek stays on the original synthesis session')
const forwardCredit = liveForward.sent.filter((m) => m.type === 'credit').reduce((sum, m) => sum + m.seconds, 0)
assert.ok(Math.abs(forwardCredit - 10.5) < 0.02, `forward seek credits the skipped range once (got ${forwardCredit})`)
console.log('ok forward seek beyond synthesized audio buffers on the same WebSocket and starts at the target')

controller.dispose()
console.log('\nALL CLIENT CONTROLLER CHECKS PASSED')
