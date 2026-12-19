/**
 * Voice dialogue — browser half.
 *
 * Adds a speaker button beside the composer's microphone (and a small notice
 * above the composer for failures). Clicking the speaker turns on voice mode
 * for the open Session: the Host's event stream announces normally completed
 * final answers, this page asks the Host to prepare a separate text for speech,
 * and only its fully arrived `speech-ready` event starts CosyVoice synthesis.
 * The original answer is never the synthesized text. Nothing is synthesized
 * from partial streams, tool output, reasoning blocks or aborted turns.
 *
 * @module @local/dsh-voice-dialog/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-voice-dialog',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'voiceDialog'
    const API_BASE = '/api/dsh-voice-dialog'
    const START_BUFFER_SECONDS = 2.5
    const SMOOTH_START_BUFFER_SECONDS = 5
    const MAX_BUFFER_SECONDS = 10
    const START_LEAD_SECONDS = 0.06
    const FLUSH_CREDIT_SECONDS = 0.5
    const BUFFER_RECOVERY_SECONDS = 30
    const BUFFER_SHRINK_SECONDS = 10
    const BUFFER_SHRINK_STEP_SECONDS = 0.5
    const EARLY_UNDERRUN_SECONDS = 15
    const CLEAN_SESSIONS_TO_RELAX = 5
    const BUFFER_MODE_STORAGE_KEY = 'dsh_voice_dialog_buffer_mode'
    const CLEAN_SESSIONS_STORAGE_KEY = 'dsh_voice_dialog_clean_sessions'
    const WS_STARTED_TIMEOUT_MS = 30000
    const INT16_RANGE = 32768
    const EVENTS_OPEN_TIMEOUT_MS = 12000
    const FIRST_AUDIO_TIMEOUT_MS = 90000
    const STREAM_STALL_TIMEOUT_MS = 60000

    const en = {
      start: 'Read replies aloud',
      stop: 'Stop reading aloud',
      toggleLabel: 'Voice dialogue',
      statusOff: 'Voice dialogue is off',
      stopped: 'Reading stopped',
      connecting: 'Connecting to speech synthesis',
      waiting: 'Voice mode is on — waiting for the next completed answer',
      preparing: 'Preparing the spoken text',
      loading: 'Starting speech synthesis',
      buffering: 'Buffering audio',
      playing: 'Reading the answer aloud',
      stopHint: 'Click to stop.',
      dismiss: 'Dismiss',
      retry: 'Retry',
      errTtsUnavailable: 'The speech service is unavailable.',
      errTtsRejected: 'The speech service rejected the request.',
      errTtsProtocol: 'The speech service returned an unexpected response.',
      errNoSpeechText: 'This answer has no ordinary text to read aloud.',
      errSpeechPrepareFailed: 'Could not prepare a separate text for speech. The original answer will not be read aloud.',
      errSpeechNotReady: 'The text prepared for speech is not ready yet.',
      errStaleMessage: 'A newer answer is already available. It will be read instead.',
      errSessionReadFailed: 'Could not read the session log.',
      errAudioUnavailable: 'Audio playback is unavailable in this browser.',
      errTtsStreamError: 'The speech stream failed.',
      errTtsCancelled: 'The speech service cancelled synthesis.',
      errTtsEmptyAudio: 'The speech service returned no audio.',
      errTtsShortAudio: 'The speech service returned incomplete audio.',
      errTtsTimeout: 'The speech service did not start in time.',
      errEventsUnavailable: 'Could not connect to the session event stream.',
      errPlayFailed: 'Could not start reading aloud.',
      errGeneric: 'Could not read the answer aloud.',
    }

    const ru = {
      start: 'Читать ответы вслух',
      stop: 'Остановить чтение вслух',
      toggleLabel: 'Голосовой диалог',
      statusOff: 'Голосовой диалог выключен',
      stopped: 'Чтение остановлено',
      connecting: 'Подключаюсь к синтезу речи',
      waiting: 'Режим чтения включён — жду следующий завершённый ответ',
      preparing: 'Готовлю текст для озвучки',
      loading: 'Запускаю синтез речи',
      buffering: 'Буферизую аудио',
      playing: 'Читаю ответ вслух',
      stopHint: 'Нажмите, чтобы остановить.',
      dismiss: 'Закрыть',
      retry: 'Повторить',
      errTtsUnavailable: 'Сервис озвучки недоступен.',
      errTtsRejected: 'Сервис озвучки отклонил запрос.',
      errTtsProtocol: 'Сервис озвучки вернул неожиданный ответ.',
      errNoSpeechText: 'В этом ответе нет обычного текста для озвучивания.',
      errSpeechPrepareFailed: 'Не удалось подготовить отдельный текст для озвучки. Исходный ответ прочитан не будет.',
      errSpeechNotReady: 'Подготовленный для озвучки текст ещё не готов.',
      errStaleMessage: 'Уже есть более новый ответ — будет прочитан он.',
      errSessionReadFailed: 'Не удалось прочитать журнал сессии.',
      errAudioUnavailable: 'В этом браузере недоступно воспроизведение звука.',
      errTtsStreamError: 'Поток озвучки завершился с ошибкой.',
      errTtsCancelled: 'Сервис озвучки отменил синтез.',
      errTtsEmptyAudio: 'Сервис озвучки не вернул аудио.',
      errTtsShortAudio: 'Сервис озвучки вернул неполное аудио.',
      errTtsTimeout: 'Сервис озвучки не запустился вовремя.',
      errEventsUnavailable: 'Не удалось подключиться к потоку событий сессии.',
      errPlayFailed: 'Не удалось начать озвучивание.',
      errGeneric: 'Не удалось озвучить ответ.',
    }

    const zh = {
      start: '朗读回复',
      stop: '停止朗读',
      toggleLabel: '语音对话',
      statusOff: '语音对话已关闭',
      stopped: '朗读已停止',
      connecting: '正在连接语音合成',
      waiting: '朗读模式已开启，等待下一条完整回复',
      preparing: '正在准备朗读文本',
      loading: '正在启动语音合成',
      buffering: '正在缓冲音频',
      playing: '正在朗读回复',
      stopHint: '点击停止。',
      dismiss: '关闭',
      retry: '重试',
      errTtsUnavailable: '语音服务不可用。',
      errTtsRejected: '语音服务拒绝了请求。',
      errTtsProtocol: '语音服务返回了异常响应。',
      errNoSpeechText: '这条回复没有可朗读的普通文本。',
      errSpeechPrepareFailed: '无法为语音合成准备单独的文本，原回复不会被朗读。',
      errSpeechNotReady: '为朗读准备的文本尚未就绪。',
      errStaleMessage: '已有更新的回复，将改为朗读新回复。',
      errSessionReadFailed: '无法读取会话日志。',
      errAudioUnavailable: '此浏览器无法播放音频。',
      errTtsStreamError: '语音流出错。',
      errTtsCancelled: '语音服务取消了合成。',
      errTtsEmptyAudio: '语音服务没有返回音频。',
      errTtsShortAudio: '语音服务返回的音频不完整。',
      errTtsTimeout: '语音服务未能及时启动。',
      errEventsUnavailable: '无法连接会话事件流。',
      errPlayFailed: '无法开始朗读。',
      errGeneric: '无法朗读这条回复。',
    }

    const ERROR_KEYS = {
      TTS_UNAVAILABLE: 'errTtsUnavailable',
      TTS_REJECTED: 'errTtsRejected',
      TTS_PROTOCOL: 'errTtsProtocol',
      NO_SPEECH_TEXT: 'errNoSpeechText',
      SPEECH_PREPARE_FAILED: 'errSpeechPrepareFailed',
      SPEECH_NOT_READY: 'errSpeechNotReady',
      STALE_MESSAGE: 'errStaleMessage',
      SESSION_READ_FAILED: 'errSessionReadFailed',
      AUDIO_UNAVAILABLE: 'errAudioUnavailable',
      TTS_STREAM_ERROR: 'errTtsStreamError',
      TTS_CANCELLED: 'errTtsCancelled',
      TTS_EMPTY_AUDIO: 'errTtsEmptyAudio',
      TTS_SHORT_AUDIO: 'errTtsShortAudio',
      TTS_TIMEOUT: 'errTtsTimeout',
      EVENTS_UNAVAILABLE: 'errEventsUnavailable',
      PLAY_FAILED: 'errPlayFailed',
    }

    /** Only genuinely external server/stream diagnostics are appended to localized copy. */
    const EXTERNAL_DETAIL_CODES = new Set(['TTS_REJECTED', 'TTS_STREAM_ERROR'])

    const PHASE_KEYS = {
      connecting: 'connecting',
      waiting: 'waiting',
      preparing: 'preparing',
      loading: 'loading',
      buffering: 'buffering',
      playing: 'playing',
    }

    /**
     * Use React's external store subscription when available (normal in DSH),
     * with a small fallback for an older renderer.
     * @param {ReturnType<typeof createVoiceController>} controller - shared voice controller.
     * @returns {any} current controller state.
     */
    function useVoiceState(controller) {
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
      }
      const [value, setValue] = React.useState(controller.getSnapshot)
      React.useEffect(() => controller.subscribe(() => setValue(controller.getSnapshot())), [controller])
      return value
    }

    /**
     * Create the one shared player/event controller. It outlives individual
     * composer renders, so a playback survives re-render but stops when its
     * Session leaves the screen (via the overlay entry's cleanup).
     * @returns {any} controller object.
     */
    function createVoiceController() {
      const readStoredBufferSeconds = () => {
        try {
          return window.localStorage.getItem(BUFFER_MODE_STORAGE_KEY) === 'smooth'
            ? SMOOTH_START_BUFFER_SECONDS
            : START_BUFFER_SECONDS
        } catch {
          return START_BUFFER_SECONDS
        }
      }
      const readStoredCleanSessions = () => {
        try {
          return Math.max(0, Number.parseInt(window.localStorage.getItem(CLEAN_SESSIONS_STORAGE_KEY) || '0', 10) || 0)
        } catch {
          return 0
        }
      }
      const storeBufferPolicy = () => {
        try {
          window.localStorage.setItem(BUFFER_MODE_STORAGE_KEY, preferredBufferSeconds > START_BUFFER_SECONDS ? 'smooth' : 'fast')
          window.localStorage.setItem(CLEAN_SESSIONS_STORAGE_KEY, String(cleanSessions))
        } catch {
          // Storage is optional; the in-memory policy still applies to this page.
        }
      }
      let state = {
        sessionId: null,
        enabled: false,
        phase: 'off',
        playbackSeq: null,
        errorCode: '',
        notice: null,
      }
      const listeners = new Set()
      let activation = 0
      let playback = 0
      let source = null
      let lastHandledSeq = 0
      /** Highest seq for which TTS playback was already requested in this activation. */
      let lastPlayedSeq = 0
      let playAbort = null
      let audioCtx = null
      let currentStream = null
      let eventsTimer = null
      let eventsDown = false
      /** Auto start-buffer target, adapted from real underruns like the server's player. */
      let preferredBufferSeconds = readStoredBufferSeconds()
      let cleanSessions = readStoredCleanSessions()

      const getSnapshot = () => state
      const subscribe = (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }
      const emit = (patch) => {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) {
          try { listener() } catch { /* one unmounted subscriber must not stop the rest */ }
        }
      }

      /** Open/resume the audio device inside the click handler so later synthesized answers may auto-play. */
      const ensureAudioContext = () => {
        if (audioCtx !== null) {
          if (audioCtx.state === 'suspended') {
            try {
              const resumed = audioCtx.resume()
              if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
            } catch { /* scheduling below reports an unusable context */ }
          }
          return audioCtx
        }
        try {
          const Ctor = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null
          if (Ctor === null) return null
          audioCtx = new Ctor()
          if (audioCtx.state === 'suspended') {
            const resumed = audioCtx.resume()
            if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
          }
          return audioCtx
        } catch {
          audioCtx = null
          return null
        }
      }

      const closeAudioContext = () => {
        const ctx = audioCtx
        audioCtx = null
        if (ctx !== null) {
          try {
            const closed = ctx.close()
            if (closed && typeof closed.catch === 'function') closed.catch(() => {})
          } catch { /* already closed */ }
        }
      }

      const closeEventSource = () => {
        if (eventsTimer !== null) {
          clearTimeout(eventsTimer)
          eventsTimer = null
        }
        if (source !== null) {
          const old = source
          source = null
          old.onopen = null
          old.onmessage = null
          old.onerror = null
          try { old.close() } catch { /* already closed */ }
        }
      }

      const stopPlayback = () => {
        playback += 1
        if (playAbort !== null) {
          const controller = playAbort
          playAbort = null
          try { controller.abort() } catch { /* already aborted */ }
        }
        if (currentStream !== null) {
          const stream = currentStream
          currentStream = null
          try { stream.stop(true) } catch { /* already closed */ }
        }
      }

      const failPlayback = (actId, sessionId, code, detail) => {
        if (actId !== activation || state.sessionId !== sessionId || !state.enabled) return
        currentStream = null
        // The Host lost the prepared text (for example after a plugin reload).
        // An explicit retry must prepare it again instead of asking for TTS.
        if (code === 'SPEECH_NOT_READY') lastPlayedSeq = 0
        emit({
          phase: 'error',
          playbackSeq: null,
          errorCode: code,
          notice: { kind: 'error', code, detail: typeof detail === 'string' ? detail : '' },
        })
      }

      /**
       * Surface a failure from the auxiliary text-preparation stage. No audio
       * request has been made and the original final text is never substituted.
       */
      const failPreparation = (actId, sessionId, seq, code) => {
        if (actId !== activation || state.sessionId !== sessionId || !state.enabled) return
        if (state.phase !== 'preparing' || state.playbackSeq !== seq) return
        const errorCode = typeof code === 'string' && code.length > 0 ? code : 'SPEECH_PREPARE_FAILED'
        emit({
          phase: 'error',
          playbackSeq: null,
          errorCode,
          notice: { kind: 'error', code: errorCode, detail: '' },
        })
      }

      /**
       * One PCM stream: buffer 2.5 s before the first start, schedule every
       * buffer back to back, credit only audio whose source has actually ended,
       * and re-buffer with an adaptive target after an underrun. A stream is
       * never restarted behind the listener's back: the text is synthesized once.
       */
      const createStream = (playId, actId, sessionId, seq, details) => {
        const ctx = audioCtx
        if (ctx === null) {
          failPlayback(actId, sessionId, 'AUDIO_UNAVAILABLE', '')
          return null
        }
        let ws
        try {
          ws = new WebSocket(details.wsUrl)
          ws.binaryType = 'arraybuffer'
        } catch (error) {
          failPlayback(actId, sessionId, 'TTS_STREAM_ERROR', error instanceof Error ? error.message : '')
          return null
        }

        const sources = new Set()
        let pending = []
        let pendingSeconds = 0
        let ended = false
        let done = false
        let started = false
        let everStarted = false
        let startedAt = null
        let lastUnderrunAt = null
        let usedUnderrun = false
        let earlyUnderrun = false
        let targetBufferSeconds = preferredBufferSeconds
        let nextShrinkAt = 0
        let sampleRate = Number.isFinite(Number(details.sampleRate)) && Number(details.sampleRate) > 0
          ? Number(details.sampleRate)
          : 24000
        let nextTime = 0
        let creditSeconds = 0
        let totalDuration = 0
        let carry = new Uint8Array(0)
        let lastAudioAt = Date.now()
        let connectTimer
        let watchdog
        const stream = { stop }

        const isCurrent = () => playback === playId && activation === actId
          && state.enabled && state.sessionId === sessionId

        const sendJson = (payload) => {
          if (ws.readyState !== 1) return
          try { ws.send(JSON.stringify(payload)) } catch { /* the socket is closing */ }
        }

        const flushCredit = () => {
          if (creditSeconds > 0.0001) {
            const seconds = creditSeconds
            creditSeconds = 0
            sendJson({ type: 'credit', seconds })
          }
        }

        const detachSocket = (close) => {
          if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined }
          if (watchdog !== undefined) { clearInterval(watchdog); watchdog = undefined }
          ws.onopen = null
          ws.onmessage = null
          ws.onerror = null
          ws.onclose = null
          if (close) {
            try { ws.close() } catch { /* already closed */ }
          }
        }

        const stopSources = () => {
          for (const node of [...sources]) {
            try { node.onended = null } catch { /* no-op */ }
            try { node.stop() } catch { /* already stopped */ }
          }
          sources.clear()
          pending = []
          pendingSeconds = 0
        }

        function stop(sendCancel) {
          if (ended) return
          ended = true
          if (sendCancel) sendJson({ type: 'cancel' })
          detachSocket(true)
          stopSources()
        }

        function settleBufferPolicy() {
          if (!everStarted) return
          if (usedUnderrun) {
            // A short fallback to the smoother start is remembered for the next
            // answer, just like the long-text player's automatic start mode.
            if (earlyUnderrun) {
              preferredBufferSeconds = Math.max(preferredBufferSeconds, SMOOTH_START_BUFFER_SECONDS)
            }
            cleanSessions = 0
            storeBufferPolicy()
          } else if (preferredBufferSeconds > START_BUFFER_SECONDS) {
            cleanSessions += 1
            if (cleanSessions >= CLEAN_SESSIONS_TO_RELAX) {
              preferredBufferSeconds = START_BUFFER_SECONDS
              cleanSessions = 0
            }
            storeBufferPolicy()
          }
        }

        function finish() {
          if (ended) return
          if (!isCurrent()) { stop(true); return }
          ended = true
          flushCredit()
          detachSocket(true)
          stopSources()
          if (currentStream === stream) currentStream = null
          settleBufferPolicy()
          emit({
            phase: 'waiting',
            playbackSeq: null,
            errorCode: '',
            notice: eventsDown ? { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } : null,
          })
        }

        function fail(code, detail) {
          if (ended) return
          ended = true
          detachSocket(true)
          stopSources()
          if (currentStream === stream) currentStream = null
          failPlayback(actId, sessionId, code, detail)
        }

        function schedule(chunk) {
          if (ended) return
          const node = ctx.createBufferSource()
          node.buffer = chunk.buffer
          node.connect(ctx.destination)
          const startAt = Math.max(nextTime, ctx.currentTime + 0.005)
          nextTime = startAt + chunk.duration
          sources.add(node)
          node.onended = () => {
            sources.delete(node)
            if (ended || !isCurrent()) return
            creditSeconds += chunk.duration
            if (creditSeconds >= FLUSH_CREDIT_SECONDS) flushCredit()
            if (done && sources.size === 0 && pending.length === 0) finish()
          }
          try {
            node.start(startAt)
          } catch (error) {
            sources.delete(node)
            fail('TTS_STREAM_ERROR', error instanceof Error ? error.message : '')
          }
        }

        function noteUnderrun() {
          if (ended || !started || done) return
          const now = ctx.currentTime
          started = false
          usedUnderrun = true
          if (startedAt !== null && now - startedAt <= EARLY_UNDERRUN_SECONDS) earlyUnderrun = true
          if (lastUnderrunAt !== null && now - lastUnderrunAt <= EARLY_UNDERRUN_SECONDS) {
            targetBufferSeconds = Math.min(MAX_BUFFER_SECONDS, targetBufferSeconds * 1.75)
          }
          lastUnderrunAt = now
          nextShrinkAt = now + BUFFER_RECOVERY_SECONDS
          sendJson({ type: 'underrun' })
          if (isCurrent()) emit({ phase: 'buffering', playbackSeq: seq, errorCode: '', notice: null })
        }

        function checkStarvation() {
          if (ended || !started || done) return false
          if (sources.size === 0 && ctx.currentTime >= nextTime - 0.005) {
            noteUnderrun()
            return true
          }
          return false
        }

        function maybeStart() {
          if (ended || started) return
          if (pendingSeconds < targetBufferSeconds && !done) return
          if (pending.length === 0) {
            if (done) {
              if (everStarted || totalDuration > 0) finish()
              else fail('TTS_EMPTY_AUDIO', '')
            }
            return
          }
          started = true
          everStarted = true
          if (startedAt === null) startedAt = ctx.currentTime
          nextTime = Math.max(nextTime, ctx.currentTime + START_LEAD_SECONDS)
          const queued = pending
          pending = []
          pendingSeconds = 0
          if (isCurrent()) emit({ phase: 'playing', playbackSeq: seq, errorCode: '', notice: null })
          for (const chunk of queued) schedule(chunk)
          if (done && sources.size === 0) finish()
        }

        function enqueueAudio(data) {
          if (ended) return
          lastAudioAt = Date.now()
          let bytes
          if (data instanceof ArrayBuffer) bytes = new Uint8Array(data)
          else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          else return
          // WebSocket frame boundaries are arbitrary: keep an odd trailing byte
          // for the next frame so a PCM16 sample split across frames stays aligned.
          let combined = bytes
          if (carry.length > 0) {
            combined = new Uint8Array(carry.length + bytes.length)
            combined.set(carry, 0)
            combined.set(bytes, carry.length)
            carry = new Uint8Array(0)
          }
          const usable = combined.byteLength - (combined.byteLength % 2)
          if (usable < combined.byteLength) carry = combined.slice(usable)
          const frames = usable >> 1
          if (frames <= 0) return
          let buffer
          try {
            buffer = ctx.createBuffer(1, frames, sampleRate)
          } catch (error) {
            fail('TTS_STREAM_ERROR', error instanceof Error ? error.message : '')
            return
          }
          const channel = buffer.getChannelData(0)
          const view = new DataView(combined.buffer, combined.byteOffset, usable)
          for (let index = 0; index < frames; index += 1) {
            channel[index] = view.getInt16(index * 2, true) / INT16_RANGE
          }
          const chunk = { buffer, duration: frames / sampleRate }
          totalDuration += chunk.duration
          if (!started) {
            pending.push(chunk)
            pendingSeconds += chunk.duration
            maybeStart()
          } else if (checkStarvation()) {
            pending.push(chunk)
            pendingSeconds += chunk.duration
            maybeStart()
          } else {
            schedule(chunk)
          }
        }

        ws.onopen = () => {
          if (ended || !isCurrent()) return
          // The server sends `started` immediately after the handshake.
        }
        ws.onmessage = (event) => {
          if (ended || !isCurrent()) return
          if (typeof event.data === 'string') {
            let message
            try { message = JSON.parse(event.data) } catch { return }
            const type = message && message.type
            if (type === 'started') {
              if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined }
              const reported = Number(message.sample_rate)
              if (Number.isFinite(reported) && reported > 0) sampleRate = reported
            } else if (type === 'done') {
              if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined }
              done = true
              const expected = Math.min(2, Math.max(0.12, (Number(details.chars) || 0) * 0.012))
              if (totalDuration <= 0) {
                fail('TTS_EMPTY_AUDIO', '')
              } else if (totalDuration < expected) {
                // A random seed can occasionally yield a token or two of audio.
                // Report it instead of silently "playing" near-silence; never
                // restart automatically, because the text may already be audible.
                fail('TTS_SHORT_AUDIO', '')
              } else {
                maybeStart()
                if (started && sources.size === 0 && pending.length === 0) finish()
              }
            } else if (type === 'error') {
              fail('TTS_STREAM_ERROR', typeof message.message === 'string' ? message.message : '')
            } else if (type === 'cancelled') {
              fail('TTS_CANCELLED', '')
            }
            return
          }
          enqueueAudio(event.data)
        }
        ws.onerror = () => {
          if (!ended) fail('TTS_STREAM_ERROR', '')
        }
        ws.onclose = () => {
          if (ended) return
          if (!done) fail('TTS_STREAM_ERROR', '')
        }

        connectTimer = setTimeout(() => {
          if (!ended && !started) fail('TTS_TIMEOUT', '')
        }, WS_STARTED_TIMEOUT_MS)
        watchdog = setInterval(() => {
          if (ended) return
          if (!isCurrent()) return
          const idleMs = Date.now() - lastAudioAt
          if (!done && idleMs > (everStarted ? STREAM_STALL_TIMEOUT_MS : FIRST_AUDIO_TIMEOUT_MS)) {
            fail('TTS_TIMEOUT', '')
            return
          }
          if (started && checkStarvation()) {
            flushCredit()
            return
          }
          if (started && nextShrinkAt > 0 && ctx.currentTime >= nextShrinkAt) {
            if (targetBufferSeconds > START_BUFFER_SECONDS) {
              targetBufferSeconds = Math.max(START_BUFFER_SECONDS, targetBufferSeconds - BUFFER_SHRINK_STEP_SECONDS)
              nextShrinkAt = ctx.currentTime + BUFFER_SHRINK_SECONDS
            } else {
              nextShrinkAt = 0
            }
          }
          flushCredit()
        }, 250)

        return stream
      }

      const attemptPlay = async (playId, actId, sessionId, seq) => {
        if (playId !== playback || actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        const abort = new AbortController()
        playAbort = abort
        let details
        try {
          const response = await fetch(`${API_BASE}/play`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ sessionId, seq }),
            signal: abort.signal,
          })
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (playAbort === abort) playAbort = null
          if (!response.ok || payload === null || payload.ok !== true) {
            const error = new Error(payload && typeof payload.message === 'string' ? payload.message : `HTTP ${response.status}`)
            error.code = payload && typeof payload.code === 'string' ? payload.code : 'PLAY_FAILED'
            throw error
          }
          details = payload
        } catch (error) {
          if (playAbort === abort) playAbort = null
          if (abort.signal.aborted || playId !== playback || actId !== activation || !state.enabled) return
          failPlayback(actId, sessionId, error && typeof error.code === 'string' ? error.code : 'PLAY_FAILED', error instanceof Error ? error.message : '')
          return
        }
        if (playId !== playback || actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        try {
          const stream = createStream(playId, actId, sessionId, seq, details)
          if (stream !== null) currentStream = stream
        } catch (error) {
          failPlayback(actId, sessionId, 'TTS_STREAM_ERROR', error instanceof Error ? error.message : '')
        }
      }

      /**
       * Ask the Host to have the language model prepare a separate spoken text.
       * The answer is not synthesizable until the Host sends `speech-ready`.
       */
      const requestPrepare = async (actId, sessionId, seq) => {
        let response
        try {
          response = await fetch(`${API_BASE}/prepare`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ sessionId, seq }),
          })
        } catch {
          failPreparation(actId, sessionId, seq, 'SPEECH_PREPARE_FAILED')
          return
        }
        let payload = null
        try { payload = await response.json() } catch { payload = null }
        if (actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        if (!response.ok || payload === null || payload.ok !== true) {
          const code = payload && typeof payload.code === 'string' ? payload.code : 'SPEECH_PREPARE_FAILED'
          failPreparation(actId, sessionId, seq, code)
        }
      }

      /**
       * A newer completed final answer replaces both old audio and old spoken
       * text. Wait for the new auxiliary answer to arrive completely first.
       */
      const beginPreparation = (sessionId, seq, actId) => {
        if (actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        lastHandledSeq = Math.max(lastHandledSeq, seq)
        stopPlayback()
        emit({ phase: 'preparing', playbackSeq: seq, errorCode: '', notice: null })
        void requestPrepare(actId, sessionId, seq)
      }

      /**
       * `speech-ready` is the only event that may start synthesis. It is emitted
       * only after the complete prepared text exists on the Host.
       */
      const playPrepared = (message, sessionId, actId) => {
        if (!message || !Number.isInteger(message.seq) || message.seq < 0) return
        if (actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        if (state.phase !== 'preparing') return
        if (message.seq !== lastHandledSeq) return
        if (message.seq <= lastPlayedSeq) return
        lastPlayedSeq = message.seq
        stopPlayback()
        const playId = playback
        emit({ phase: 'loading', playbackSeq: message.seq, errorCode: '', notice: null })
        void attemptPlay(playId, actId, sessionId, message.seq)
      }

      const openEvents = (sessionId, actId) => {
        closeEventSource()
        eventsDown = false
        let events
        try {
          events = new EventSource(`${API_BASE}/events?sessionId=${encodeURIComponent(sessionId)}`, { withCredentials: true })
        } catch {
          emit({ phase: 'error', errorCode: 'EVENTS_UNAVAILABLE', notice: { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } })
          return
        }
        source = events
        eventsTimer = setTimeout(() => {
          eventsTimer = null
          if (actId !== activation || !state.enabled) return
          if (state.phase !== 'connecting' && state.phase !== 'waiting') return
          if (state.notice !== null && state.notice.code === 'EVENTS_UNAVAILABLE') return
          emit({ notice: { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } })
        }, EVENTS_OPEN_TIMEOUT_MS)
        events.onopen = () => {
          if (actId !== activation) return
          if (eventsTimer !== null) {
            clearTimeout(eventsTimer)
            eventsTimer = null
          }
          eventsDown = false
          if (!state.enabled) return
          const patch = {}
          if (state.notice !== null && state.notice.code === 'EVENTS_UNAVAILABLE') patch.notice = null
          if (state.phase === 'connecting') patch.phase = 'waiting'
          if (Object.keys(patch).length > 0) emit(patch)
          // A reconnected stream may have lost the Host-side preparation when
          // the previous connection closed. Re-request the still-current text.
          if (state.phase === 'preparing' && state.playbackSeq !== null) {
            void requestPrepare(actId, sessionId, state.playbackSeq)
          }
        }
        events.onmessage = (event) => {
          if (actId !== activation || !state.enabled || state.sessionId !== sessionId) return
          let message
          try { message = JSON.parse(event.data) } catch { return }
          if (message === null || typeof message !== 'object') return
          if (message.type === 'ready') {
            if (message.readError === true) {
              emit({
                notice: { kind: 'error', code: 'SESSION_READ_FAILED', detail: '' },
                ...(state.phase === 'connecting' ? { phase: 'waiting' } : {}),
              })
              return
            }
            if (state.notice !== null && (state.notice.code === 'EVENTS_UNAVAILABLE' || state.notice.code === 'SESSION_READ_FAILED')) {
              emit({ notice: null })
            }
            if (message.last && Number.isInteger(message.last.seq) && message.last.seq > lastHandledSeq) {
              beginPreparation(sessionId, message.last.seq, actId)
            }
            else if (state.phase === 'connecting') emit({ phase: 'waiting' })
          } else if (message.type === 'final') {
            const seq = message.message && message.message.seq
            if (Number.isInteger(seq) && seq >= 0 && seq > lastHandledSeq) beginPreparation(sessionId, seq, actId)
          } else if (message.type === 'speech-ready') {
            playPrepared(message, sessionId, actId)
          } else if (message.type === 'speech-prepare-error') {
            if (Number.isInteger(message.seq) && message.seq === lastHandledSeq) {
              failPreparation(actId, sessionId, message.seq, typeof message.code === 'string' ? message.code : 'SPEECH_PREPARE_FAILED')
            }
          }
        }
        events.onerror = () => {
          // EventSource reconnects on its own. A reconnecting stream keeps an
          // active reading alive; the next `ready` replays only a newer answer.
          if (actId !== activation || !state.enabled) return
          eventsDown = true
          if (state.phase === 'preparing' || state.phase === 'loading' || state.phase === 'buffering' || state.phase === 'playing' || state.phase === 'error') return
          if (state.notice !== null && state.notice.code === 'EVENTS_UNAVAILABLE') return
          emit({ notice: { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } })
        }
      }

      const enable = (sessionId) => {
        activation += 1
        const actId = activation
        closeEventSource()
        stopPlayback()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId, enabled: true, phase: 'connecting', playbackSeq: null, errorCode: '', notice: null })
        openEvents(sessionId, actId)
      }

      const disable = () => {
        activation += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: state.sessionId, enabled: false, phase: 'off', playbackSeq: null, errorCode: '', notice: null })
      }

      const toggle = (sessionId) => {
        if (typeof sessionId !== 'string' || sessionId.length === 0) return
        if (state.enabled && state.sessionId === sessionId) {
          disable()
          return
        }
        // Must happen synchronously in the click handler: this unlocks audio
        // for later replies, which arrive without another user gesture.
        const ctx = ensureAudioContext()
        if (ctx === null) {
          emit({
            sessionId,
            enabled: false,
            phase: 'off',
            playbackSeq: null,
            errorCode: '',
            notice: { kind: 'error', code: 'AUDIO_UNAVAILABLE', detail: '' },
          })
          return
        }
        enable(sessionId)
      }

      const leave = (sessionId) => {
        if (state.sessionId !== sessionId) return
        activation += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: null, enabled: false, phase: 'off', playbackSeq: null, errorCode: '', notice: null })
      }

      const dismissNotice = () => {
        if (state.notice !== null) emit({ notice: null })
      }

      const retry = (sessionId) => {
        if (state.sessionId !== sessionId || !state.enabled || state.phase !== 'error' || lastHandledSeq <= 0) return
        if (ensureAudioContext() === null) {
          emit({ notice: { kind: 'error', code: 'AUDIO_UNAVAILABLE', detail: '' } })
          return
        }
        stopPlayback()
        if (lastPlayedSeq < lastHandledSeq) {
          // Preparation failed before any synthesis request: retry only that
          // stage. There is still no raw-answer fallback.
          emit({ phase: 'preparing', playbackSeq: lastHandledSeq, errorCode: '', notice: null })
          void requestPrepare(activation, sessionId, lastHandledSeq)
          return
        }
        const playId = playback
        emit({ phase: 'loading', playbackSeq: lastHandledSeq, errorCode: '', notice: null })
        void attemptPlay(playId, activation, sessionId, lastHandledSeq)
      }

      const dispose = () => {
        activation += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: null, enabled: false, phase: 'off', playbackSeq: null, errorCode: '', notice: null })
        listeners.clear()
      }

      return { getSnapshot, subscribe, toggle, leave, dismissNotice, retry, dispose }
    }

    /** Speaker glyph with two sound arcs, drawn like the composer microphone (18px, thin outline, currentColor). */
    function SpeakerGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 18,
        height: 18,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        vectorEffect: 'non-scaling-stroke',
        d: 'M2 5H4.1L7.47 1.88C7.77 1.6 8.2 1.8 8.2 2.2V13.8C8.2 14.2 7.77 14.4 7.47 14.12L4.1 11H2C1.72 11 1.5 10.78 1.5 10.5V5.5C1.5 5.22 1.72 5 2 5Z',
      }),
      h('path', {
        className: 'dsh-voice-wave dsh-voice-wave-1',
        vectorEffect: 'non-scaling-stroke',
        d: 'M10.46 5.91C11.91 6.93 11.91 9.07 10.46 10.09',
      }),
      h('path', {
        className: 'dsh-voice-wave dsh-voice-wave-2',
        vectorEffect: 'non-scaling-stroke',
        d: 'M12.01 3.7C15 5.79 15 10.21 12.01 12.3',
      }))
    }

    const STYLES = `
.dsh-voice-trigger {
  position: relative;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
}
.dsh-voice-trigger:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
@media (hover: hover) {
  .dsh-voice-trigger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-voice-trigger:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-voice-trigger svg { display: block; flex: none; width: 18px; height: 18px; }
.dsh-voice-trigger::after {
  content: '';
  display: none;
  position: absolute;
  top: 5px;
  right: 5px;
  box-sizing: border-box;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.dsh-voice-trigger[data-dsh-voice-phase="waiting"]::after,
.dsh-voice-trigger[data-dsh-voice-phase="playing"]::after,
.dsh-voice-trigger[data-dsh-voice-phase="error"]::after { display: block; }
.dsh-voice-trigger[data-dsh-voice-phase="connecting"]::after,
.dsh-voice-trigger[data-dsh-voice-phase="preparing"]::after,
.dsh-voice-trigger[data-dsh-voice-phase="loading"]::after {
  display: block;
  border: 1.5px solid currentColor;
  background: transparent;
}
.dsh-voice-trigger[data-dsh-voice-phase="connecting"],
.dsh-voice-trigger[data-dsh-voice-phase="waiting"],
.dsh-voice-trigger[data-dsh-voice-phase="preparing"],
.dsh-voice-trigger[data-dsh-voice-phase="loading"],
.dsh-voice-trigger[data-dsh-voice-phase="playing"] { color: var(--dsw-alias-state-business-primary); }
.dsh-voice-trigger[data-dsh-voice-phase="error"] { color: var(--dsw-alias-state-error-primary); }
.dsh-voice-trigger[data-dsh-voice-phase="connecting"] svg,
.dsh-voice-trigger[data-dsh-voice-phase="preparing"] svg,
.dsh-voice-trigger[data-dsh-voice-phase="loading"] svg { animation: dsh-voice-breathe 1.05s ease-in-out infinite; }
.dsh-voice-trigger[data-dsh-voice-phase="playing"] .dsh-voice-wave,
.dsh-voice-trigger[data-dsh-voice-phase="loading"] .dsh-voice-wave { animation: dsh-voice-wave 0.9s ease-in-out infinite; }
.dsh-voice-trigger[data-dsh-voice-phase="playing"] .dsh-voice-wave-2,
.dsh-voice-trigger[data-dsh-voice-phase="loading"] .dsh-voice-wave-2 { animation-delay: -0.3s; }
@keyframes dsh-voice-breathe { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes dsh-voice-wave { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .dsh-voice-trigger svg,
  .dsh-voice-trigger .dsh-voice-wave { animation: none !important; }
}
.dsh-voice-sr {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  clip-path: inset(50%) !important;
  white-space: nowrap !important;
  border: 0 !important;
}
/* Put the speaker between the microphone activity and Send when the composer's
   known layout is present. If a future DSH renames these structural classes,
   both rules stop matching together and the button stays in its allocated slot. */
[data-composer-card]:has(> [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"]) [data-dsh-voice-trigger] {
  position: absolute;
  right: calc(8px + 32px + 12px);
  bottom: calc(8px + 2px);
  z-index: 1;
}
[data-composer-card]:has([data-dsh-voice-trigger]) > [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"] {
  margin-left: 40px;
}
[data-composer-card]:has(> [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"] + [class*="_primary"]) [data-dsh-voice-trigger] {
  right: calc(8px + 32px + 12px + 32px + 12px);
}
@container (max-width: 560px) {
  [data-composer-card]:has(> [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"]) [data-dsh-voice-trigger] {
    right: calc(8px + 32px + 8px);
  }
  [data-composer-card]:has([data-dsh-voice-trigger]) > [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"] {
    margin-left: 36px;
  }
  [data-composer-card]:has(> [class*="_row"] > [class*="_trailing"]:not([class*="_trailingActive"]) > [class*="_activity"] + [class*="_primary"] + [class*="_primary"]) [data-dsh-voice-trigger] {
    right: calc(8px + 32px + 8px + 32px + 8px);
  }
}
.dsh-voice-notice {
  position: absolute;
  right: 12px;
  bottom: calc(100% + 8px);
  z-index: 20;
  box-sizing: border-box;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  max-width: min(440px, calc(100% - 24px));
  padding: 8px 10px 8px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft, none);
  font-size: 12px;
  line-height: 18px;
}
.dsh-voice-notice-text {
  min-width: 0;
  max-height: 72px;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
.dsh-voice-notice-action,
.dsh-voice-notice-close {
  flex: none;
  box-sizing: border-box;
  min-width: 28px;
  height: 28px;
  padding: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.dsh-voice-notice-action {
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.dsh-voice-notice-close {
  width: 28px;
  margin: -4px -4px 0 0;
  border: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 16px;
  line-height: 28px;
}
@media (hover: hover) {
  .dsh-voice-notice-action:hover,
  .dsh-voice-notice-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dsh-voice-notice-action:focus-visible,
.dsh-voice-notice-close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
`

    /**
     * Localize one error object from the controller.
     * @param {(key: string) => string} t - bound Voice dialogue translator.
     * @param {{code: string, detail: string}} notice - error notice.
     * @returns {string} localized message with optional server detail.
     */
    function noticeText(t, notice) {
      const key = ERROR_KEYS[notice.code] || 'errGeneric'
      const translated = t(key)
      const base = typeof translated === 'string' && translated !== '' && translated !== key ? translated : t('errGeneric')
      if (!EXTERNAL_DETAIL_CODES.has(notice.code) || typeof notice.detail !== 'string') return base
      const detail = notice.detail.trim()
      if (detail === '') return base
      return `${base} ${detail.length > 240 ? `${detail.slice(0, 239)}…` : detail}`
    }

    /** The compact speaker button in the composer toolbar. */
    function VoiceButton({ sessionId, controller, t }) {
      const state = useVoiceState(controller)
      const active = state.enabled && state.sessionId === sessionId
      const rawPhase = active ? state.phase : 'idle'
      const currentNotice = active && state.notice !== null && state.notice.kind === 'error' ? state.notice : null
      const phase = currentNotice !== null && (rawPhase === 'connecting' || rawPhase === 'waiting') ? 'error' : rawPhase
      const phaseKey = PHASE_KEYS[rawPhase]
      let title = t('start')
      let liveText = t('statusOff')
      if (active) {
        if (currentNotice !== null) {
          const detail = noticeText(t, currentNotice)
          title = `${detail}. ${t('stopHint')}`
          liveText = detail
        } else if (rawPhase === 'error') {
          const detail = noticeText(t, state.notice !== null ? state.notice : { code: state.errorCode, detail: '' })
          title = `${detail}. ${t('stopHint')}`
          liveText = detail
        } else if (phaseKey !== undefined) {
          title = `${t(phaseKey)}. ${t('stopHint')}`
          liveText = t(phaseKey)
        }
      }
      return h(React.Fragment, null,
        h('style', { key: 'voice-dialog-style' }, STYLES),
        h('button', {
          type: 'button',
          className: 'dsh-voice-trigger',
          'data-dsh-voice-trigger': '',
          'data-dsh-voice-phase': phase,
          'aria-label': t('toggleLabel'),
          'aria-pressed': active,
          title,
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => controller.toggle(sessionId),
        }, h(SpeakerGlyph)),
        h('span', {
          key: 'voice-dialog-status',
          className: 'dsh-voice-sr',
          role: 'status',
          'aria-live': 'polite',
          'aria-atomic': 'true',
        }, liveText))
    }

    /** The failure notice above the composer; its cleanup stops a reading when the Session leaves. */
    function VoiceNotice({ sessionId, controller, t }) {
      const state = useVoiceState(controller)
      React.useEffect(() => () => controller.leave(sessionId), [controller, sessionId])
      const notice = state.sessionId === sessionId && state.notice !== null && state.notice.kind === 'error'
        ? state.notice
        : null
      if (notice === null) return null
      const canRetry = state.phase === 'error' && state.enabled
      return h('div', { className: 'dsh-voice-notice', role: 'alert', 'data-dsh-voice-notice': '' },
        h('span', { className: 'dsh-voice-notice-text' }, noticeText(t, notice)),
        canRetry
          ? h('button', {
            type: 'button',
            className: 'dsh-voice-notice-action',
            onClick: () => controller.retry(sessionId),
          }, t('retry'))
          : null,
        h('button', {
          type: 'button',
          className: 'dsh-voice-notice-close',
          'aria-label': t('dismiss'),
          title: t('dismiss'),
          onClick: () => controller.dismissNotice(),
        }, '×'))
    }

    /**
     * Register the locale dictionaries, the speaker button and the notice entry.
     * @param {any} ctx - Client context.
     * @returns {void}
     */
    function apply(ctx) {
      const addDictionary = (locale, dictionary) => ctx.effect(() => {
        try {
          return ctx.locale.register(NS, locale, dictionary)
        } catch {
          // A deployment that rejects an optional language keeps the other dictionaries.
          return () => {}
        }
      }, `voice-dialog: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
      addDictionary('zh', zh)

      const controller = createVoiceController()
      ctx.effect(() => () => controller.dispose(), 'voice-dialog: player lifecycle')

      ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
        name: 'conversation.input.right',
        id: 'voice-dialog',
        order: 0,
        locale: NS,
      }, (props) => h(VoiceButton, { ...props, controller })))
      ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
        name: 'conversation.input.overlay',
        id: 'voice-dialog-notice',
        order: 6,
        locale: NS,
      }, (props) => h(VoiceNotice, { ...props, controller })))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
