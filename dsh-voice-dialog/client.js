/**
 * Voice dialogue — browser half.
 *
 * Adds a speaker button beside the composer's microphone (and a small notice
 * above the composer for failures). Clicking the speaker turns on voice mode
 * for the open Session: the Host's event stream announces normally completed
 * final answers, this page asks the Host to prepare a separate text for speech,
 * and only its fully arrived `speech-ready` event starts speech synthesis.
 * The original answer is never the synthesized text. Nothing is synthesized
 * from partial streams, tool output, reasoning blocks or aborted turns.
 * On demand, a separate document-portaled window shows the prepared text with
 * Russian transcriptions of English words, followed by the Latin originals in
 * parentheses. Those annotations are muted and are not sent to the synthesizer. Any
 * explicit stress marks are highlighted; the default sends none because the
 * synthesizer has no reliable Russian stress control.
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
    const SPEECH_TEXT_PATH = `${API_BASE}/speech-text`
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
    const PROGRESS_TICK_MS = 250
    const DEFAULT_SECONDS_PER_CHAR = 0.07
    const MIN_SECONDS_PER_CHAR = 0.02
    const MAX_SECONDS_PER_CHAR = 0.3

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
      paused: 'Reading paused',
      finished: 'Finished reading',
      pause: 'Pause reading',
      resume: 'Resume reading',
      replay: 'Replay from the beginning',
      replayShort: 'Start over',
      stopVoice: 'Turn off voice mode',
      playerLabel: 'Speech playback controls',
      seekLabel: 'Reading position',
      elapsedTime: '{current} of {total}',
      approximateDuration: 'Total duration is being estimated until synthesis finishes',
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
      errTextViewFailed: 'Could not load the text prepared for synthesis.',
      errGeneric: 'Could not read the answer aloud.',
      textOpen: 'Synthesizer text',
      textOpenLabel: 'Show the prepared text and its unpronounced English originals',
      textWindowTitle: 'Text for synthesis',
      textWindowDescription: 'Prepared text for reading. English words are written as Russian pronunciation; their original spelling in parentheses is not sent to the synthesizer.',
      textLoading: 'Loading the text…',
      textPreparing: 'Preparing text for the new answer…',
      textStats: 'Characters: {chars} · stress marks: {marks}',
      textLegend: 'Stressed vowels are highlighted. Stress is written as a vowel followed by U+0301: за\u0301мок, замо\u0301к.',
      textLegendPlain: 'Parenthesized English originals are shown for reference only and are not sent to the synthesizer. No stress marks are added: OmniVoice has no reliable Russian stress control.',
      textAnnotationHint: 'Reference only: the speech service does not pronounce this English original.',
      textCopy: 'Copy text',
      textCopied: 'Copied',
      textCopyFailed: 'Could not copy',
      textCloseLabel: 'Close the synthesis text window',
      textRetry: 'Try again',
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
      paused: 'Чтение на паузе',
      finished: 'Чтение завершено',
      pause: 'Поставить чтение на паузу',
      resume: 'Продолжить чтение',
      replay: 'Повторить текст с начала',
      replayShort: 'С начала',
      stopVoice: 'Выключить озвучку',
      playerLabel: 'Управление озвучкой',
      seekLabel: 'Позиция чтения',
      elapsedTime: '{current} из {total}',
      approximateDuration: 'Общая длительность уточняется до окончания синтеза',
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
      errTextViewFailed: 'Не удалось загрузить подготовленный для синтеза текст.',
      errGeneric: 'Не удалось озвучить ответ.',
      textOpen: 'Текст для синтеза',
      textOpenLabel: 'Показать подготовленный текст и непроизносимые английские оригиналы',
      textWindowTitle: 'Текст для синтеза',
      textWindowDescription: 'Подготовленный текст для чтения. Английские слова переданы по-русски, а их английское написание в скобках синтезатору не отправляется.',
      textLoading: 'Загружаю текст…',
      textPreparing: 'Готовлю текст для нового ответа…',
      textStats: 'Символов: {chars} · знаков ударения: {marks}',
      textLegend: 'Ударная гласная подсвечена. Ударение записано знаком U+0301 сразу после гласной: за\u0301мок, замо\u0301к.',
      textLegendPlain: 'Английские оригиналы в скобках показаны только для справки и в синтезатор не отправляются. Знаки ударения не добавляются: надёжного управления русским ударением у OmniVoice нет.',
      textAnnotationHint: 'Только для справки: синтезатор этот английский оригинал не произносит.',
      textCopy: 'Копировать текст',
      textCopied: 'Скопировано',
      textCopyFailed: 'Не удалось скопировать',
      textCloseLabel: 'Закрыть окно текста для синтеза',
      textRetry: 'Повторить',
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
      paused: '朗读已暂停',
      finished: '朗读完成',
      pause: '暂停朗读',
      resume: '继续朗读',
      replay: '从头重新朗读',
      replayShort: '从头开始',
      stopVoice: '关闭语音模式',
      playerLabel: '朗读播放控制',
      seekLabel: '朗读位置',
      elapsedTime: '{current} / {total}',
      approximateDuration: '合成结束前，总时长仍为估算值',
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
      errTextViewFailed: '无法加载为语音合成准备的文本。',
      errGeneric: '无法朗读这条回复。',
      textOpen: '合成文本',
      textOpenLabel: '显示准备好的文本及不朗读的英文原词',
      textWindowTitle: '用于合成的文本',
      textWindowDescription: '用于朗读的准备文本。英文单词按俄语读音书写，括号中的英文原词不会发送给语音合成器。',
      textLoading: '正在加载文本…',
      textPreparing: '正在为新回复准备文本…',
      textStats: '字符数：{chars} · 重音标记：{marks}',
      textLegend: '重读元音已高亮。重音写作元音后跟 U+0301：за\u0301мок, замо\u0301к。',
      textLegendPlain: '括号中的英文原词仅供查看，不会发送给语音合成器。不添加重音标记，因为 OmniVoice 没有可靠的俄语重音控制。',
      textAnnotationHint: '仅供参考：语音合成器不会朗读这个英文原词。',
      textCopy: '复制文本',
      textCopied: '已复制',
      textCopyFailed: '复制失败',
      textCloseLabel: '关闭合成文本窗口',
      textRetry: '重试',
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
      SPEECH_TEXT_FAILED: 'errTextViewFailed',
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
      paused: 'paused',
      finished: 'finished',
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

    /** Fresh viewer state: no prepared text is retained while the window is closed. */
    function closedTextView() {
      return { open: false, seq: null, status: 'closed', text: '', chars: 0, marks: 0, errorCode: '', detail: '' }
    }

    /** Count explicit combining acute accents (U+0301) in the synthesized text. */
    function countStressMarks(text) {
      let count = 0
      for (let index = 0; index < text.length; index += 1) {
        if (text[index] === '\u0301') count += 1
      }
      return count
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
        preparedSeq: null,
        errorCode: '',
        notice: null,
        progress: null,
        textView: closedTextView(),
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
      /** Ignores stale viewer responses after close, reload, or a newer answer. */
      let textRequest = 0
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
        const resumeContext = state.phase === 'paused' && audioCtx !== null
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
        // Pause suspends the whole AudioContext. A newer answer may arrive
        // while paused, so unlock the context again for the next stream.
        if (resumeContext) {
          try {
            const resumed = audioCtx.resume()
            if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
          } catch { /* the next stream reports a dead context */ }
        }
      }

      const failPlayback = (actId, sessionId, code, detail) => {
        if (actId !== activation || state.sessionId !== sessionId || !state.enabled) return
        currentStream = null
        // The Host lost the prepared text (for example after a plugin reload).
        // An explicit retry must prepare it again instead of asking for TTS.
        let textView = state.textView
        if (code === 'SPEECH_NOT_READY') {
          lastPlayedSeq = 0
          textRequest += 1
          textView = state.textView.open
            ? { ...closedTextView(), open: true, status: 'error', errorCode: code, detail: typeof detail === 'string' ? detail : '' }
            : closedTextView()
        }
        emit({
          phase: 'error',
          playbackSeq: null,
          preparedSeq: code === 'SPEECH_NOT_READY' ? null : state.preparedSeq,
          errorCode: code,
          notice: { kind: 'error', code, detail: typeof detail === 'string' ? detail : '' },
          progress: null,
          textView,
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
        textRequest += 1
        const textView = state.textView.open
          ? { ...closedTextView(), open: true, status: 'error', errorCode, detail: '' }
          : closedTextView()
        emit({
          phase: 'error',
          playbackSeq: null,
          preparedSeq: null,
          errorCode,
          notice: { kind: 'error', code: errorCode, detail: '' },
          progress: null,
          textView,
        })
      }

      /** Stop or resume audio without leaving voice mode. */
      const togglePause = (sessionId) => {
        if (state.sessionId !== sessionId || !state.enabled || currentStream === null) return
        if (state.phase === 'paused') {
          currentStream.resume()
          return
        }
        if (state.phase === 'finished') {
          currentStream.restart()
          return
        }
        if (state.phase === 'playing' || state.phase === 'buffering' || state.phase === 'loading') {
          currentStream.pause()
        }
      }

      /** Play the current answer from its first sample. Uses the cached PCM. */
      const replay = (sessionId) => {
        if (state.sessionId !== sessionId || !state.enabled || currentStream === null) return
        currentStream.restart()
      }

      /** Move the current answer's playback position in audio seconds. */
      const seek = (sessionId, seconds) => {
        if (state.sessionId !== sessionId || !state.enabled || currentStream === null) return
        if (!Number.isFinite(Number(seconds))) return
        currentStream.seek(Number(seconds))
      }

      /**
       * One PCM stream with a seekable in-memory timeline. Synthesis still
       * streams directly from CosyVoice: playback starts as soon as the target
       * start buffer is ready and keeps receiving while the listener reads.
       * Every decoded chunk is retained for the lifetime of the current answer,
       * so pause uses the AudioContext clock and replay/seek never request a
       * second synthesis of the same prepared text. A forward seek beyond the
       * received audio stays on the same stream and waits for synthesis to
       * catch up with the chosen position.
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

        const chunks = []
        const sources = new Set()
        let pending = []
        let pendingSeconds = 0
        let destroyed = false
        let finishedPlayback = false
        let done = false
        let started = false
        let everStarted = false
        let paused = false
        let pausedReturnPhase = 'buffering'
        let pausedAt = 0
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
        let anchorTime = 0
        let anchorPosition = 0
        let scheduledUntil = 0
        let creditTarget = 0
        let creditSent = 0
        let totalDuration = 0
        let carry = new Uint8Array(0)
        let lastAudioAt = Date.now()
        let connectTimer
        let ticker
        let segmentChars = 0
        let segmentStartDuration = 0
        let synthesizedChars = 0
        let secondsPerChar = DEFAULT_SECONDS_PER_CHAR
        let lastProgressKey = ''
        const stream = { stop: destroy, pause, resume, seek, restart }

        const isCurrent = () => playback === playId && activation === actId
          && state.enabled && state.sessionId === sessionId

        const sendJson = (payload) => {
          if (ws.readyState !== 1) return
          try { ws.send(JSON.stringify(payload)) } catch { /* the socket is closing */ }
        }

        const estimateDuration = () => {
          const chars = Number(details.chars)
          let estimated = Number.isFinite(chars) && chars > 0 ? chars * DEFAULT_SECONDS_PER_CHAR : 0
          if (synthesizedChars > 0) {
            const remaining = Math.max(0, (Number.isFinite(chars) ? chars : synthesizedChars) - synthesizedChars)
            estimated = totalDuration + remaining * secondsPerChar
          }
          return Math.max(totalDuration, estimated, 0.1)
        }

        const progressDuration = () => done ? totalDuration : Math.max(totalDuration, estimateDuration())

        const currentPosition = () => {
          if (finishedPlayback) return totalDuration
          if (!started) return anchorPosition
          const pos = anchorPosition + (ctx.currentTime - anchorTime)
          return Math.max(anchorPosition, Math.min(scheduledUntil, pos))
        }

        const progressSnapshot = () => {
          const duration = Math.max(0, progressDuration())
          const position = Math.max(0, Math.min(currentPosition(), duration))
          return {
            seq,
            position,
            duration,
            buffered: Math.min(totalDuration, duration),
            approximate: !done,
          }
        }

        const progressKey = (progress) => [
          Math.round(progress.position * 10),
          Math.round(progress.duration * 10),
          Math.round(progress.buffered * 10),
          progress.approximate ? 1 : 0,
        ].join('|')

        function publishProgress(force) {
          if (destroyed) return
          const progress = progressSnapshot()
          const key = progressKey(progress)
          if (!force && key === lastProgressKey) return
          lastProgressKey = key
          emit({ progress })
        }

        function emitPhase(phase) {
          if (destroyed) return
          const progress = progressSnapshot()
          lastProgressKey = progressKey(progress)
          emit({
            phase,
            playbackSeq: seq,
            errorCode: '',
            notice: null,
            progress,
          })
        }

        const flushCredit = () => {
          if (destroyed || finishedPlayback) return
          const delta = creditTarget - creditSent
          if (delta <= 0.0001) return
          if (ws.readyState !== 1) return
          creditSent = creditTarget
          sendJson({ type: 'credit', seconds: delta })
        }

        const advanceCredit = (position) => {
          const limit = done ? totalDuration : progressDuration()
          const clamped = Math.max(0, Math.min(position, limit))
          if (Number.isFinite(clamped) && clamped > creditTarget) creditTarget = clamped
        }

        const detachSocket = (close) => {
          if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined }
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
        }

        const stopTicker = () => {
          if (ticker !== undefined) {
            clearInterval(ticker)
            ticker = undefined
          }
        }

        function destroy(sendCancel) {
          if (destroyed) return
          destroyed = true
          if (sendCancel) sendJson({ type: 'cancel' })
          detachSocket(true)
          stopTicker()
          stopSources()
          pending = []
          pendingSeconds = 0
          chunks.length = 0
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

        function finishNatural() {
          if (destroyed) return
          if (!isCurrent()) { destroy(true); return }
          if (!everStarted && totalDuration <= 0) {
            fail('TTS_EMPTY_AUDIO', '')
            return
          }
          advanceCredit(totalDuration)
          flushCredit()
          finishedPlayback = true
          started = false
          paused = false
          anchorPosition = totalDuration
          scheduledUntil = totalDuration
          pending = []
          pendingSeconds = 0
          detachSocket(true)
          stopTicker()
          settleBufferPolicy()
          const exactProgress = {
            seq,
            position: totalDuration,
            duration: totalDuration,
            buffered: totalDuration,
            approximate: false,
          }
          lastProgressKey = progressKey(exactProgress)
          emit({
            phase: 'finished',
            playbackSeq: seq,
            errorCode: '',
            notice: eventsDown ? { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } : null,
            progress: exactProgress,
          })
        }

        function fail(code, detail) {
          if (destroyed) return
          destroyed = true
          detachSocket(true)
          stopTicker()
          stopSources()
          pending = []
          pendingSeconds = 0
          chunks.length = 0
          if (currentStream === stream) currentStream = null
          failPlayback(actId, sessionId, code, detail)
        }

        function schedulePart(part) {
          if (destroyed) return
          const node = ctx.createBufferSource()
          node.buffer = part.buffer
          node.connect(ctx.destination)
          let startAt = nextTime
          const earliest = ctx.currentTime + 0.005
          if (startAt < earliest) {
            const gap = earliest - startAt
            anchorTime += gap
            startAt = earliest
          }
          const duration = Math.min(part.duration, Math.max(0, part.buffer.duration - part.offset))
          sources.add(node)
          node.onended = () => {
            sources.delete(node)
            if (destroyed || !isCurrent()) return
            if (done && sources.size === 0 && pending.length === 0) finishNatural()
          }
          try {
            node.start(startAt, part.offset, duration)
          } catch (error) {
            sources.delete(node)
            fail('TTS_STREAM_ERROR', error instanceof Error ? error.message : '')
            return
          }
          nextTime = startAt + part.duration
          scheduledUntil = part.end
        }

        function noteUnderrun() {
          if (destroyed || !started || done || paused) return
          const now = ctx.currentTime
          started = false
          anchorPosition = scheduledUntil
          usedUnderrun = true
          if (startedAt !== null && now - startedAt <= EARLY_UNDERRUN_SECONDS) earlyUnderrun = true
          if (lastUnderrunAt !== null && now - lastUnderrunAt <= EARLY_UNDERRUN_SECONDS) {
            targetBufferSeconds = Math.min(MAX_BUFFER_SECONDS, targetBufferSeconds * 1.75)
          }
          lastUnderrunAt = now
          nextShrinkAt = now + BUFFER_RECOVERY_SECONDS
          sendJson({ type: 'underrun' })
          advanceCredit(anchorPosition)
          flushCredit()
          emitPhase('buffering')
        }

        function checkStarvation() {
          if (destroyed || !started || done || paused) return false
          if (sources.size === 0 && ctx.currentTime >= nextTime - 0.005) {
            noteUnderrun()
            return true
          }
          return false
        }

        function maybeStart() {
          if (destroyed || started || paused || finishedPlayback) return
          if (pendingSeconds < targetBufferSeconds && !done) return
          if (pending.length === 0) {
            if (done) {
              if (everStarted || totalDuration > 0) finishNatural()
              else fail('TTS_EMPTY_AUDIO', '')
            }
            return
          }
          if (done && anchorPosition >= totalDuration - 0.0001) {
            finishNatural()
            return
          }
          if (ctx.state === 'suspended') {
            try {
              const resumed = ctx.resume()
              if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
            } catch { /* scheduling below leaves the error to the source node */ }
          }
          started = true
          everStarted = true
          if (startedAt === null) startedAt = ctx.currentTime
          anchorTime = ctx.currentTime + START_LEAD_SECONDS
          nextTime = anchorTime
          scheduledUntil = anchorPosition
          const queued = pending
          pending = []
          pendingSeconds = 0
          emitPhase('playing')
          for (const part of queued) {
            schedulePart(part)
            if (destroyed) return
          }
          if (done && sources.size === 0 && pending.length === 0) finishNatural()
        }

        function queuePartsFrom(position) {
          pending = []
          pendingSeconds = 0
          for (const chunk of chunks) {
            if (chunk.end <= position + 0.000001) continue
            const start = Math.max(position, chunk.start)
            const offset = Math.max(0, start - chunk.start)
            const duration = chunk.end - start
            if (duration <= 0.000001) continue
            pending.push({ buffer: chunk.buffer, offset, duration, start, end: chunk.end })
            pendingSeconds += duration
          }
        }

        function enqueueAudio(data) {
          if (destroyed) return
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
          const duration = frames / sampleRate
          const chunk = { buffer, duration, start: totalDuration, end: totalDuration + duration }
          totalDuration = chunk.end
          chunks.push(chunk)
          if (!started) {
            const start = Math.max(anchorPosition, chunk.start)
            if (chunk.end > start + 0.000001) {
              const offset = start - chunk.start
              pending.push({ buffer, offset, duration: chunk.end - start, start, end: chunk.end })
              pendingSeconds += chunk.end - start
              maybeStart()
            }
          } else if (checkStarvation()) {
            pending.push({ buffer, offset: 0, duration, start: chunk.start, end: chunk.end })
            pendingSeconds += duration
            maybeStart()
          } else {
            schedulePart({ buffer, offset: 0, duration, start: chunk.start, end: chunk.end })
          }
          publishProgress(false)
        }

        function tick() {
          if (destroyed || finishedPlayback) return
          publishProgress(false)
          if (paused) return
          if (started) {
            advanceCredit(currentPosition())
            flushCredit()
          }
          if (!isCurrent()) return
          const idleMs = Date.now() - lastAudioAt
          if (!done && idleMs > (everStarted ? STREAM_STALL_TIMEOUT_MS : FIRST_AUDIO_TIMEOUT_MS)) {
            fail('TTS_TIMEOUT', '')
            return
          }
          if (started) {
            if (checkStarvation()) return
            if (nextShrinkAt > 0 && ctx.currentTime >= nextShrinkAt) {
              if (targetBufferSeconds > START_BUFFER_SECONDS) {
                targetBufferSeconds = Math.max(START_BUFFER_SECONDS, targetBufferSeconds - BUFFER_SHRINK_STEP_SECONDS)
                nextShrinkAt = ctx.currentTime + BUFFER_SHRINK_SECONDS
              } else {
                nextShrinkAt = 0
              }
            }
          }
          flushCredit()
        }

        function startTicker() {
          if (ticker !== undefined || destroyed) return
          ticker = setInterval(tick, PROGRESS_TICK_MS)
        }

        function pause() {
          if (destroyed || finishedPlayback || paused) return false
          if (state.phase !== 'playing' && state.phase !== 'buffering' && state.phase !== 'loading') return false
          paused = true
          pausedReturnPhase = state.phase === 'playing' ? 'playing' : state.phase === 'loading' ? 'loading' : 'buffering'
          pausedAt = Date.now()
          advanceCredit(currentPosition())
          flushCredit()
          try {
            const suspended = ctx.suspend()
            if (suspended && typeof suspended.catch === 'function') suspended.catch(() => {})
          } catch { /* the context may already be unavailable */ }
          emitPhase('paused')
          return true
        }

        function resume() {
          if (destroyed || finishedPlayback || !paused) return false
          paused = false
          lastAudioAt += Math.max(0, Date.now() - pausedAt)
          pausedAt = 0
          try {
            const resumed = ctx.resume()
            if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
          } catch { /* scheduling and the watchdog will surface a dead context */ }
          if (started) emitPhase('playing')
          else {
            maybeStart()
            if (!destroyed && !started && !finishedPlayback) {
              emitPhase(pausedReturnPhase === 'loading' && totalDuration === 0 ? 'loading' : 'buffering')
            }
          }
          return true
        }

        function seek(raw) {
          if (destroyed || !isCurrent()) return false
          const requested = Number(raw)
          if (!Number.isFinite(requested)) return false
          const wasPaused = paused
          advanceCredit(currentPosition())
          flushCredit()
          stopSources()
          const duration = progressDuration()
          let target = Math.max(0, Math.min(requested, duration))
          if (done) target = Math.min(target, totalDuration)
          anchorPosition = target
          scheduledUntil = target
          pending = []
          pendingSeconds = 0
          started = false
          finishedPlayback = false
          if (target > creditTarget) {
            creditTarget = Math.max(creditTarget, Math.min(target, duration))
          }
          flushCredit()
          if (done && target >= totalDuration - 0.0001) {
            anchorPosition = totalDuration
            finishedPlayback = true
            paused = false
            if (wasPaused) {
              try {
                const resumed = ctx.resume()
                if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
              } catch { /* replay will surface an unusable context */ }
            }
            stopTicker()
            const exactProgress = {
              seq,
              position: totalDuration,
              duration: totalDuration,
              buffered: totalDuration,
              approximate: false,
            }
            lastProgressKey = progressKey(exactProgress)
            emit({
              phase: 'finished',
              playbackSeq: seq,
              errorCode: '',
              notice: eventsDown ? { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } : null,
              progress: exactProgress,
            })
            return true
          }
          queuePartsFrom(target)
          if (wasPaused) {
            publishProgress(true)
            return true
          }
          if (done) {
            startTicker()
            maybeStart()
            return true
          }
          startTicker()
          if (pendingSeconds >= targetBufferSeconds) maybeStart()
          else emitPhase('buffering')
          return true
        }

        function restart() {
          if (destroyed || !isCurrent()) return false
          if (paused) {
            paused = false
            lastAudioAt += Math.max(0, Date.now() - pausedAt)
            pausedAt = 0
            try {
              const resumed = ctx.resume()
              if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
            } catch { /* playback will report an unusable context */ }
          }
          finishedPlayback = false
          return seek(0)
        }

        ws.onopen = () => {
          if (destroyed || !isCurrent()) return
          flushCredit()
          // The server sends `started` immediately after the handshake.
        }
        ws.onmessage = (event) => {
          if (destroyed || !isCurrent()) return
          if (typeof event.data === 'string') {
            let message
            try { message = JSON.parse(event.data) } catch { return }
            const type = message && message.type
            if (type === 'started') {
              if (connectTimer !== undefined) { clearTimeout(connectTimer); connectTimer = undefined }
              const reported = Number(message.sample_rate)
              if (Number.isFinite(reported) && reported > 0) sampleRate = reported
            } else if (type === 'segment') {
              if (message.state === 'start') {
                segmentChars = typeof message.text === 'string' ? message.text.length : 0
                segmentStartDuration = totalDuration
              } else if (message.state === 'end') {
                const segmentAudio = totalDuration - segmentStartDuration
                if (segmentChars > 0 && segmentAudio > 0) {
                  const observed = segmentAudio / segmentChars
                  if (Number.isFinite(observed)) {
                    secondsPerChar = Math.min(MAX_SECONDS_PER_CHAR, Math.max(MIN_SECONDS_PER_CHAR, observed))
                  }
                  synthesizedChars += segmentChars
                }
                segmentChars = 0
                publishProgress(false)
              }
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
              } else if (anchorPosition > totalDuration) {
                anchorPosition = totalDuration
                scheduledUntil = totalDuration
                pending = []
                pendingSeconds = 0
                if (!paused) finishNatural()
              } else {
                if (started && !paused) advanceCredit(currentPosition())
                maybeStart()
                if (!paused && started && sources.size === 0 && pending.length === 0) finishNatural()
                publishProgress(true)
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
          if (!destroyed) fail('TTS_STREAM_ERROR', '')
        }
        ws.onclose = () => {
          if (destroyed) return
          if (!done) fail('TTS_STREAM_ERROR', '')
        }

        connectTimer = setTimeout(() => {
          if (!destroyed && !started) fail('TTS_TIMEOUT', '')
        }, WS_STARTED_TIMEOUT_MS)
        startTicker()
        publishProgress(true)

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
       * Fetch the exact text for the open viewer. Only `speech-ready` makes a
       * seq eligible. Responses that arrive after the window closed, a reload
       * started, or a newer answer superseded the text are discarded.
       */
      const loadSpeechText = async (actId, sessionId, seq) => {
        if (actId !== activation || !state.enabled || state.sessionId !== sessionId || state.preparedSeq !== seq) return
        const requestId = ++textRequest
        emit({ textView: { ...closedTextView(), open: true, seq, status: 'loading' } })
        let response
        try {
          response = await fetch(`${SPEECH_TEXT_PATH}?sessionId=${encodeURIComponent(sessionId)}&seq=${encodeURIComponent(String(seq))}`, {
            method: 'GET',
            headers: { accept: 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
          })
        } catch {
          if (requestId !== textRequest || actId !== activation || state.preparedSeq !== seq || !state.textView.open) return
          emit({ textView: { ...state.textView, seq, status: 'error', errorCode: 'SPEECH_TEXT_FAILED', detail: '' } })
          return
        }
        let payload = null
        try { payload = await response.json() } catch { payload = null }
        if (requestId !== textRequest || actId !== activation || !state.enabled || state.sessionId !== sessionId
          || state.preparedSeq !== seq || !state.textView.open) return
        if (!response.ok || payload === null || payload.ok !== true || payload.seq !== seq || typeof payload.text !== 'string') {
          const errorCode = payload !== null && typeof payload.code === 'string' ? payload.code : 'SPEECH_TEXT_FAILED'
          const detail = payload !== null && typeof payload.detail === 'string' ? payload.detail : ''
          emit({ textView: { ...state.textView, seq, status: 'error', errorCode, detail } })
          return
        }
        emit({
          textView: {
            ...state.textView,
            seq,
            status: 'ready',
            text: payload.text,
            chars: payload.text.length,
            marks: countStressMarks(payload.text),
            errorCode: '',
            detail: '',
          },
        })
      }

      /** Open the separate text window for the current, fully prepared answer. */
      const openText = (sessionId) => {
        if (!state.enabled || state.sessionId !== sessionId || state.textView.open) return
        if (state.preparedSeq === null || state.preparedSeq !== lastHandledSeq) return
        void loadSpeechText(activation, sessionId, state.preparedSeq)
      }

      /** Close the window and drop its text from the page. */
      const closeText = () => {
        textRequest += 1
        emit({ textView: closedTextView() })
      }

      /** Reload the current text, or retry preparation if that is what failed. */
      const retryText = (sessionId) => {
        if (!state.enabled || state.sessionId !== sessionId || !state.textView.open) return
        if (state.preparedSeq !== null && state.preparedSeq === lastHandledSeq) {
          void loadSpeechText(activation, sessionId, state.preparedSeq)
          return
        }
        if (state.phase === 'error') retry(sessionId)
      }

      /**
       * A newer completed final answer replaces both old audio and old spoken
       * text. Wait for the new auxiliary answer to arrive completely first.
       */
      const beginPreparation = (sessionId, seq, actId) => {
        if (actId !== activation || !state.enabled || state.sessionId !== sessionId) return
        lastHandledSeq = Math.max(lastHandledSeq, seq)
        stopPlayback()
        textRequest += 1
        emit({
          phase: 'preparing',
          playbackSeq: seq,
          preparedSeq: null,
          errorCode: '',
          notice: null,
          progress: null,
          textView: state.textView.open
            ? { ...closedTextView(), open: true, status: 'preparing' }
            : closedTextView(),
        })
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
        emit({ phase: 'loading', playbackSeq: message.seq, preparedSeq: message.seq, errorCode: '', notice: null, progress: null })
        if (state.textView.open) void loadSpeechText(actId, sessionId, message.seq)
        void attemptPlay(playId, actId, sessionId, message.seq)
      }

      const openEvents = (sessionId, actId) => {
        closeEventSource()
        eventsDown = false
        let events
        try {
          events = new EventSource(`${API_BASE}/events?sessionId=${encodeURIComponent(sessionId)}`, { withCredentials: true })
        } catch {
          emit({ phase: 'error', errorCode: 'EVENTS_UNAVAILABLE', notice: { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' }, progress: null })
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
          if (state.phase === 'preparing' || state.phase === 'loading' || state.phase === 'buffering' || state.phase === 'playing' || state.phase === 'paused' || state.phase === 'error') return
          if (state.notice !== null && state.notice.code === 'EVENTS_UNAVAILABLE') return
          emit({ notice: { kind: 'error', code: 'EVENTS_UNAVAILABLE', detail: '' } })
        }
      }

      const enable = (sessionId) => {
        activation += 1
        const actId = activation
        textRequest += 1
        closeEventSource()
        stopPlayback()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId, enabled: true, phase: 'connecting', playbackSeq: null, preparedSeq: null, errorCode: '', notice: null, progress: null, textView: closedTextView() })
        openEvents(sessionId, actId)
      }

      const disable = () => {
        activation += 1
        textRequest += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: state.sessionId, enabled: false, phase: 'off', playbackSeq: null, preparedSeq: null, errorCode: '', notice: null, progress: null, textView: closedTextView() })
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
            preparedSeq: null,
            errorCode: '',
            notice: { kind: 'error', code: 'AUDIO_UNAVAILABLE', detail: '' },
            progress: null,
            textView: closedTextView(),
          })
          return
        }
        enable(sessionId)
      }

      const leave = (sessionId) => {
        if (state.sessionId !== sessionId) return
        activation += 1
        textRequest += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: null, enabled: false, phase: 'off', playbackSeq: null, preparedSeq: null, errorCode: '', notice: null, progress: null, textView: closedTextView() })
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
          textRequest += 1
          emit({
            phase: 'preparing',
            playbackSeq: lastHandledSeq,
            preparedSeq: null,
            errorCode: '',
            notice: null,
            progress: null,
            textView: state.textView.open
              ? { ...closedTextView(), open: true, seq: lastHandledSeq, status: 'preparing' }
              : closedTextView(),
          })
          void requestPrepare(activation, sessionId, lastHandledSeq)
          return
        }
        const playId = playback
        emit({ phase: 'loading', playbackSeq: lastHandledSeq, errorCode: '', notice: null, progress: null })
        void attemptPlay(playId, activation, sessionId, lastHandledSeq)
      }

      const dispose = () => {
        activation += 1
        textRequest += 1
        closeEventSource()
        stopPlayback()
        closeAudioContext()
        lastHandledSeq = 0
        lastPlayedSeq = 0
        eventsDown = false
        emit({ sessionId: null, enabled: false, phase: 'off', playbackSeq: null, preparedSeq: null, errorCode: '', notice: null, progress: null, textView: closedTextView() })
        listeners.clear()
      }

      return { getSnapshot, subscribe, toggle, leave, dismissNotice, retry, dispose, togglePause, replay, seek, openText, closeText, retryText }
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
.dsh-voice-trigger[data-dsh-voice-phase="paused"]::after,
.dsh-voice-trigger[data-dsh-voice-phase="finished"]::after,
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
.dsh-voice-trigger[data-dsh-voice-phase="playing"],
.dsh-voice-trigger[data-dsh-voice-phase="paused"],
.dsh-voice-trigger[data-dsh-voice-phase="finished"] { color: var(--dsw-alias-state-business-primary); }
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
.dsh-voice-overlay {
  position: absolute;
  right: 12px;
  bottom: calc(100% + 8px);
  z-index: 20;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  max-width: min(460px, calc(100% - 24px));
  pointer-events: none;
}
.dsh-voice-overlay > * { pointer-events: auto; }
.dsh-voice-player {
  box-sizing: border-box;
  width: 380px;
  max-width: 100%;
  padding: 8px 10px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft, none);
  font-size: 12px;
  line-height: 18px;
}
.dsh-voice-player-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsh-voice-player-status {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-voice-player-time {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dsh-voice-player-button {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.dsh-voice-player-button-primary { color: var(--dsw-alias-label-primary); }
.dsh-voice-player-button:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
@media (hover: hover) {
  .dsh-voice-player-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-voice-player-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-voice-player-button svg { display: block; width: 16px; height: 16px; }
.dsh-voice-player-range {
  -webkit-appearance: none;
  appearance: none;
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 18px;
  margin: 5px 0 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
}
.dsh-voice-player-range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(to right,
    var(--dsw-alias-label-primary) 0,
    var(--dsw-alias-label-primary) var(--dsh-voice-progress, 0%),
    color-mix(in srgb, var(--dsw-alias-label-primary) 70%, transparent) var(--dsh-voice-progress, 0%),
    color-mix(in srgb, var(--dsw-alias-label-primary) 70%, transparent) 100%);
}
.dsh-voice-player-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  margin-top: -4px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-label-primary);
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-overlay);
}
.dsh-voice-player-range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 70%, transparent);
}
.dsh-voice-player-range::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--dsw-alias-label-primary);
}
.dsh-voice-player-range::-moz-range-thumb {
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  border: none;
  border-radius: 50%;
  background: var(--dsw-alias-label-primary);
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-overlay);
}
.dsh-voice-player-range:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: var(--dsw-radius-sm); }
.dsh-voice-notice {
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 8px;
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
.dsh-voice-text-trigger {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft, none);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.dsh-voice-text-trigger svg { display: block; flex: none; width: 16px; height: 16px; }
.dsh-voice-text-trigger:active { background: var(--dsw-alias-interactive-bg-active); }
@media (hover: hover) {
  .dsh-voice-text-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-voice-text-trigger:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-voice-text-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
  overscroll-behavior: contain;
}
.dsh-voice-text-mask {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.45));
  backdrop-filter: var(--dsw-mask-blur, none);
}
.dsh-voice-text-dialog {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: min(760px, 100%);
  max-height: 100%;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-panel, var(--dsw-radius-md));
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-overlay));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-prominent, var(--dsw-elevation-soft, none));
}
.dsh-voice-text-dialog:focus { outline: none; }
.dsh-voice-text-header {
  display: flex;
  flex: none;
  align-items: flex-start;
  gap: 12px;
  padding: 22px 24px 14px;
}
.dsh-voice-text-heading { flex: 1; min-width: 0; }
.dsh-voice-text-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.dsh-voice-text-description {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.dsh-voice-text-close {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px -4px 0 0;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 20px;
  line-height: 28px;
}
.dsh-voice-text-close:active { background: var(--dsw-alias-interactive-bg-active); }
@media (hover: hover) {
  .dsh-voice-text-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dsh-voice-text-close:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dsh-voice-text-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 0 24px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.dsh-voice-text-legend {
  display: flex;
  flex: none;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 9px 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-overlay));
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 19px;
}
.dsh-voice-text-legend-sample {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 22px;
  margin-top: -1px;
  color: var(--dsw-alias-label-primary);
  font-size: 15px;
  line-height: 22px;
}
.dsh-voice-text-mark {
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent);
  color: inherit;
  font-weight: inherit;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
.dsh-voice-text-annotation {
  color: var(--dsw-alias-label-secondary);
  font-style: italic;
  font-weight: inherit;
}
.dsh-voice-text-paper {
  box-sizing: border-box;
  flex: 0 0 auto;
  min-height: 96px;
  padding: 18px 20px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-overlay));
  color: var(--dsw-alias-label-primary);
  font-size: 15px;
  line-height: 28px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  cursor: text;
  user-select: text;
}
.dsh-voice-text-paper:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-voice-text-status {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 0 4px;
}
.dsh-voice-text-loading-text,
.dsh-voice-text-error-text {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
}
.dsh-voice-text-loading-text { color: var(--dsw-alias-label-secondary); }
.dsh-voice-text-error-text { color: var(--dsw-alias-label-primary); }
.dsh-voice-text-footer {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  padding: 12px 24px 20px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-voice-text-stats {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 18px;
}
.dsh-voice-text-button {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
.dsh-voice-text-button:active { background: var(--dsw-alias-interactive-bg-active); }
@media (hover: hover) {
  .dsh-voice-text-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-voice-text-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
@media (max-width: 560px) {
  .dsh-voice-text-root { padding: 12px; }
  .dsh-voice-text-header { padding: 16px 16px 10px; }
  .dsh-voice-text-body { padding: 0 16px 12px; }
  .dsh-voice-text-paper { padding: 14px; }
  .dsh-voice-text-footer { flex-wrap: wrap; padding: 10px 16px 14px; }
}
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

    /** Compact remote-control glyph for the replay/play/pause actions. */
    function PlaybackGlyph({ kind }) {
      const common = {
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }
      if (kind === 'pause') {
        return h('svg', common,
          h('path', { d: 'M5.5 3.5v9M10.5 3.5v9' }))
      }
      if (kind === 'replay') {
        return h('svg', common,
          h('path', { d: 'M12.8 8a4.8 4.8 0 1 1-1.4-3.4' }),
          h('path', { d: 'M12.8 3v2.8h-2.8' }))
      }
      if (kind === 'stop') {
        return h('svg', common,
          h('rect', { x: 4.5, y: 4.5, width: 7, height: 7, rx: 1.25, fill: 'currentColor', stroke: 'none' }))
      }
      return h('svg', common,
        h('path', { d: 'M5 3.2 12.2 8 5 12.8V3.2Z', fill: 'currentColor', stroke: 'none' }))
    }

    /** Document glyph for opening the separate synthesis-text window. */
    function TextGlyph() {
      const common = {
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }
      return h('svg', common,
        h('path', { d: 'M3.5 2h6l3 3v9h-9V2Z' }),
        h('path', { d: 'M9.5 2v3h3M5.5 8h5M5.5 10.5h5' }))
    }

    /**
     * Render the exact text with only its stressed vowel clusters wrapped in
     * spans. No characters are added, removed or reordered, so selection and
     * the Copy action both yield the prepared string unchanged.
     */
    function renderStressMarkedText(text, keyPrefix = 'stress') {
      const parts = []
      let plain = ''
      let key = 0
      let index = 0
      while (index < text.length) {
        let end = index + 1
        while (end < text.length && text[end] === '\u0301') end += 1
        if (end > index + 1) {
          if (plain !== '') {
            parts.push(plain)
            plain = ''
          }
          parts.push(h('span', {
            key: `dsh-voice-${keyPrefix}-${key}`,
            className: 'dsh-voice-text-mark',
          }, text.slice(index, end)))
          key += 1
        } else {
          plain += text[index]
        }
        index = end
      }
      if (plain !== '') parts.push(plain)
      return parts
    }

    /**
     * Find balanced parenthetical groups containing Latin letters: the English
     * originals that the Host removes before synthesis. This only adds styled
     * spans around the existing characters; it never changes the prepared text.
     */
    function englishAnnotationRanges(text) {
      const stack = []
      const ranges = []
      for (let index = 0; index < text.length; index += 1) {
        const char = text[index]
        if (char === '\n') {
          stack.length = 0
        } else if (char === '(') {
          stack.push(index)
        } else if (char === ')' && stack.length > 0) {
          const start = stack.pop()
          if (/\p{Script=Latin}/u.test(text.slice(start + 1, index))) ranges.push([start, index + 1])
        }
      }
      ranges.sort((left, right) => left[0] - right[0])
      const merged = []
      for (const range of ranges) {
        const previous = merged[merged.length - 1]
        if (previous !== undefined && range[0] < previous[1]) previous[1] = Math.max(previous[1], range[1])
        else merged.push([...range])
      }
      return merged
    }

    /**
     * Render the prepared text: stress marks keep their highlight and the
     * parenthesized English originals are muted because CosyVoice never reads
     * them. The character sequence is preserved for selection and copying.
     */
    function renderPreparedText(text, annotationTitle) {
      const ranges = englishAnnotationRanges(text)
      if (ranges.length === 0) return renderStressMarkedText(text)
      const parts = []
      let cursor = 0
      for (let index = 0; index < ranges.length; index += 1) {
        const [start, end] = ranges[index]
        if (start > cursor) parts.push(...renderStressMarkedText(text.slice(cursor, start), `pre-${index}`))
        parts.push(h('span', {
          key: `dsh-voice-annotation-${index}`,
          className: 'dsh-voice-text-annotation',
          title: annotationTitle,
          'data-dsh-voice-text-annotation': '',
        }, text.slice(start, end)))
        cursor = end
      }
      if (cursor < text.length) parts.push(...renderStressMarkedText(text.slice(cursor), 'post'))
      return parts
    }

    /**
     * Separate, body-portaled window with the prepared synthesizer text. The
     * mask blocks the page, Tab stays inside, Escape closes, and focus returns
     * to the invoking control. The exact text is kept only in controller state
     * while the window is open.
     */
    function SpeechTextViewer({ sessionId, controller, t, state, Portal }) {
      const view = state.textView
      const dialogRef = React.useRef(null)
      const copyToken = React.useRef(0)
      const viewRef = React.useRef(view)
      viewRef.current = view
      const [copyStatus, setCopyStatus] = React.useState('idle')
      const titleId = 'dsh-voice-text-title'
      const descriptionId = 'dsh-voice-text-description'

      // Layout effects run before the browser paints and their cleanups run
      // before React removes the dialog, so focus can be returned to the real
      // opener instead of racing the DOM removal in a passive cleanup.
      React.useLayoutEffect(() => {
        const dialog = dialogRef.current
        if (dialog === null) return undefined
        const doc = dialog.ownerDocument
        const previous = doc.activeElement
        try { dialog.focus({ preventScroll: true }) } catch { try { dialog.focus() } catch { /* focus is optional */ } }
        // Keep the rest of the application out of the accessibility and focus
        // order while this modal owns the foreground. The portal wrapper is a
        // direct body child and stays active.
        const portalLayer = typeof dialog.closest === 'function' ? dialog.closest('[data-document-portal]') : null
        const inertRecords = []
        if (portalLayer !== null && portalLayer.parentElement === doc.body) {
          for (const element of [...doc.body.children]) {
            if (element === portalLayer || element.tagName === 'SCRIPT' || element.tagName === 'STYLE' || element.tagName === 'LINK') continue
            inertRecords.push({ element, inert: element.inert === true, ariaHidden: element.getAttribute('aria-hidden') })
            element.inert = true
            element.setAttribute('aria-hidden', 'true')
          }
        }
        // The mask has no scroll box of its own; stop wheel/touch scrolling
        // from chaining into the document behind it.
        const html = doc.documentElement
        const body = doc.body
        const previousHtmlOverflow = html !== null ? html.style.overflow : ''
        const previousBodyOverflow = body !== null ? body.style.overflow : ''
        if (html !== null) html.style.overflow = 'hidden'
        if (body !== null) body.style.overflow = 'hidden'
        const focusable = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
          if (event.key === 'Escape' && !event.shiftKey) {
            event.preventDefault()
            event.stopPropagation()
            if (!event.repeat) controller.closeText()
            return
          }
          if (event.key !== 'Tab') return
          const items = [...dialog.querySelectorAll(focusable)]
            .filter((item) => !item.closest('[inert], [hidden]'))
          const first = items[0] ?? dialog
          const last = items[items.length - 1] ?? dialog
          const active = doc.activeElement
          const atEdge = event.shiftKey ? active === first : active === last
          if (active === dialog || !dialog.contains(active) || atEdge) {
            event.preventDefault()
            const target = event.shiftKey ? last : first
            try { target.focus() } catch { /* focus is optional */ }
          }
        }
        doc.addEventListener('keydown', onKeyDown, true)
        return () => {
          doc.removeEventListener('keydown', onKeyDown, true)
          copyToken.current += 1
          for (const record of inertRecords.reverse()) {
            record.element.inert = record.inert
            if (record.ariaHidden === null) record.element.removeAttribute('aria-hidden')
            else record.element.setAttribute('aria-hidden', record.ariaHidden)
          }
          if (html !== null) html.style.overflow = previousHtmlOverflow
          if (body !== null) body.style.overflow = previousBodyOverflow
          // The old trigger is replaced when a newer answer changes the
          // prepared-text state. Prefer the current trigger in this Session;
          // if voice mode was turned off, return focus to its speaker instead.
          const snapshot = controller.getSnapshot()
          let target = null
          if (snapshot.sessionId === sessionId) {
            target = doc.querySelector(snapshot.enabled ? '[data-dsh-voice-text-open]' : '[data-dsh-voice-trigger]')
          }
          if (target === null && previous !== null && previous.isConnected === true && !dialog.contains(previous)
            && typeof previous.focus === 'function') target = previous
          if (target !== null && target.isConnected === true && !dialog.contains(target) && typeof target.focus === 'function') {
            try { target.focus({ preventScroll: true }) } catch { try { target.focus() } catch { /* the trigger may be gone */ } }
          }
        }
      }, [controller, sessionId])

      // A status change can remove the focused copy/retry button. Keep focus
      // on the dialog in that case, while preserving a deliberate Tab target.
      React.useLayoutEffect(() => {
        const dialog = dialogRef.current
        if (dialog === null) return
        const doc = dialog.ownerDocument
        if (!dialog.contains(doc.activeElement)) {
          try { dialog.focus({ preventScroll: true }) } catch { try { dialog.focus() } catch { /* focus is optional */ } }
        }
      }, [view.seq, view.status])

      // Copy feedback belongs to one particular rendered text. Any state or
      // answer change invalidates an older clipboard promise and resets it.
      React.useEffect(() => {
        copyToken.current += 1
        setCopyStatus('idle')
      }, [view.seq, view.status])

      React.useEffect(() => {
        if (copyStatus !== 'copied' && copyStatus !== 'failed') return undefined
        const timer = setTimeout(() => { setCopyStatus('idle') }, copyStatus === 'copied' ? 2500 : 4000)
        return () => clearTimeout(timer)
      }, [copyStatus])

      const copyText = () => {
        const token = ++copyToken.current
        const seq = view.seq
        const text = view.text
        let clipboard
        try { clipboard = window.navigator && window.navigator.clipboard } catch { clipboard = null }
        if (clipboard === null || clipboard === undefined || typeof clipboard.writeText !== 'function') {
          setCopyStatus('failed')
          return
        }
        let pending
        try { pending = clipboard.writeText(text) } catch { setCopyStatus('failed'); return }
        const stillCurrent = () => copyToken.current === token && viewRef.current.seq === seq
          && viewRef.current.status === 'ready' && viewRef.current.text === text
        Promise.resolve(pending).then(
          () => { if (stillCurrent()) setCopyStatus('copied') },
          () => { if (stillCurrent()) setCopyStatus('failed') },
        )
      }

      let content = null
      let footer = null
      if (view.status === 'ready') {
        const stats = String(t('textStats'))
          .split('{chars}').join(String(view.chars))
          .split('{marks}').join(String(view.marks))
        const copyLabel = copyStatus === 'copied'
          ? t('textCopied')
          : copyStatus === 'failed'
            ? t('textCopyFailed')
            : t('textCopy')
        content = [
          h('p', { key: 'legend', className: 'dsh-voice-text-legend' },
            h('span', {
              className: view.marks > 0
                ? 'dsh-voice-text-mark dsh-voice-text-legend-sample'
                : 'dsh-voice-text-annotation dsh-voice-text-legend-sample',
              'aria-hidden': 'true',
            }, view.marks > 0 ? 'а\u0301' : '(en)'),
            h('span', null, view.marks > 0 ? t('textLegend') : t('textLegendPlain'))),
          h('div', {
            key: `paper-${view.seq}`,
            className: 'dsh-voice-text-paper',
            'data-dsh-voice-text-paper': '',
            tabIndex: 0,
          }, renderPreparedText(view.text, t('textAnnotationHint'))),
        ]
        footer = h('div', { className: 'dsh-voice-text-footer' },
          h('span', { className: 'dsh-voice-text-stats', 'data-dsh-voice-text-stats': '' }, stats),
          h('button', {
            type: 'button',
            className: 'dsh-voice-text-button',
            'data-dsh-voice-text-copy': '',
            onClick: copyText,
          }, copyLabel),
          h('span', {
            className: 'dsh-voice-sr',
            role: 'status',
            'aria-live': 'polite',
            'aria-atomic': 'true',
            'data-dsh-voice-text-copy-status': '',
          }, copyStatus === 'copied' ? t('textCopied') : copyStatus === 'failed' ? t('textCopyFailed') : ''))
      } else if (view.status === 'error') {
        content = h('div', { className: 'dsh-voice-text-status', role: 'alert', 'data-dsh-voice-text-error': '' },
          h('p', { className: 'dsh-voice-text-error-text' },
            noticeText(t, { code: view.errorCode || 'SPEECH_TEXT_FAILED', detail: view.detail || '' })),
          h('button', {
            type: 'button',
            className: 'dsh-voice-text-button',
            'data-dsh-voice-text-retry': '',
            onClick: () => controller.retryText(sessionId),
          }, t('textRetry')))
      } else {
        content = h('div', { className: 'dsh-voice-text-status', role: 'status', 'data-dsh-voice-text-loading': '' },
          h('p', { className: 'dsh-voice-text-loading-text' },
            view.status === 'preparing' ? t('textPreparing') : t('textLoading')))
      }

      const dialog = h('div', { className: 'dsh-voice-text-root', role: 'presentation' },
        h('div', {
          className: 'dsh-voice-text-mask',
          'aria-hidden': 'true',
          onClick: () => controller.closeText(),
        }),
        h('div', {
          ref: dialogRef,
          tabIndex: -1,
          className: 'dsh-voice-text-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-describedby': descriptionId,
          'data-dsh-voice-text-dialog': '',
        },
        h('div', { className: 'dsh-voice-text-header' },
          h('div', { className: 'dsh-voice-text-heading' },
            h('h2', { id: titleId, className: 'dsh-voice-text-title' }, t('textWindowTitle')),
            h('p', { id: descriptionId, className: 'dsh-voice-text-description' }, t('textWindowDescription'))),
          h('button', {
            type: 'button',
            className: 'dsh-voice-text-close',
            'aria-label': t('textCloseLabel'),
            title: t('textCloseLabel'),
            'data-dsh-voice-text-close': '',
            onClick: () => controller.closeText(),
          }, '×')),
        h('div', { className: 'dsh-voice-text-body' }, content),
        footer))

      return Portal === null || Portal === undefined ? dialog : h(Portal, null, dialog)
    }

    function formatPlaybackTime(value) {
      const seconds = Math.max(0, Math.floor(Number(value) || 0))
      const minutes = Math.floor(seconds / 60)
      const rest = seconds % 60
      return `${minutes}:${String(rest).padStart(2, '0')}`
    }

    /** Small transport panel above the composer: pause/resume, replay and a seekable timeline. */
    function VoicePlayer({ sessionId, controller, t, state, progress }) {
      const phase = state.phase
      const phaseKey = PHASE_KEYS[phase]
      const statusText = phaseKey !== undefined ? t(phaseKey) : t('playing')
      const duration = Math.max(0, Number(progress.duration) || 0)
      const position = Math.max(0, Math.min(Number(progress.position) || 0, duration))
      const approximate = progress.approximate === true
      const total = formatPlaybackTime(duration)
      const totalLabel = approximate ? `≈ ${total}` : total
      const timeLabel = String(t('elapsedTime'))
        .split('{current}').join(formatPlaybackTime(position))
        .split('{total}').join(totalLabel)
      const progressPercent = duration > 0 ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0
      const finished = phase === 'finished'
      const paused = phase === 'paused'
      let primaryKind = 'pause'
      let primaryLabel = t('pause')
      let primaryAction = () => controller.togglePause(sessionId)
      if (finished) {
        primaryKind = 'replay'
        primaryLabel = t('replay')
        primaryAction = () => controller.replay(sessionId)
      } else if (paused) {
        primaryKind = 'play'
        primaryLabel = t('resume')
      }
      return h('div', {
        className: 'dsh-voice-player',
        'data-dsh-voice-player': '',
        role: 'group',
        'aria-label': t('playerLabel'),
      },
      h('div', { className: 'dsh-voice-player-top' },
        h('button', {
          type: 'button',
          className: 'dsh-voice-player-button dsh-voice-player-button-primary',
          'data-dsh-voice-playback': '',
          'aria-label': primaryLabel,
          title: primaryLabel,
          onClick: primaryAction,
        }, h(PlaybackGlyph, { kind: primaryKind })),
        finished
          ? null
          : h('button', {
            type: 'button',
            className: 'dsh-voice-player-button',
            'data-dsh-voice-replay': '',
            'aria-label': t('replay'),
            title: t('replay'),
            onClick: () => controller.replay(sessionId),
          }, h(PlaybackGlyph, { kind: 'replay' })),
        h('span', { className: 'dsh-voice-player-status' }, statusText),
        h('span', {
          className: 'dsh-voice-player-time',
          title: approximate ? t('approximateDuration') : timeLabel,
        }, timeLabel),
        h('button', {
          type: 'button',
          className: 'dsh-voice-player-button',
          'data-dsh-voice-stop': '',
          'aria-label': t('stopVoice'),
          title: t('stopVoice'),
          onClick: () => controller.toggle(sessionId),
        }, h(PlaybackGlyph, { kind: 'stop' }))),
      h('input', {
        type: 'range',
        className: 'dsh-voice-player-range',
        'data-dsh-voice-progress': '',
        min: 0,
        max: Math.max(duration, 0.05),
        step: 0.05,
        value: position,
        'aria-label': t('seekLabel'),
        'aria-valuetext': timeLabel,
        title: approximate ? t('approximateDuration') : timeLabel,
        style: { '--dsh-voice-progress': `${progressPercent}%` },
        onChange: (event) => controller.seek(sessionId, Number(event.currentTarget.value)),
      }))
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

    /** Playback controls and the failure notice above the composer; cleanup leaves the Session. */
    function VoiceNotice({ sessionId, controller, t, useDocumentPortal }) {
      const state = useVoiceState(controller)
      // Host supplies this standard hook. It portals the dialog to the document
      // body because the docked composer may contain transformed ancestors.
      const DocumentPortal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      React.useEffect(() => () => controller.leave(sessionId), [controller, sessionId])
      const active = state.enabled && state.sessionId === sessionId
      const notice = active && state.notice !== null && state.notice.kind === 'error'
        ? state.notice
        : null
      const progress = active && state.progress !== null && state.progress.seq === state.playbackSeq
        ? state.progress
        : null
      const showTextView = active && state.preparedSeq !== null
      const viewerOpen = active && state.textView.open
      if (notice === null && progress === null && !showTextView && !viewerOpen) return null
      const canRetry = state.phase === 'error' && state.enabled
      return h('div', { className: 'dsh-voice-overlay', 'data-dsh-voice-overlay': '' },
        progress !== null
          ? h(VoicePlayer, {
            key: 'player',
            sessionId,
            controller,
            t,
            state,
            progress,
          })
          : null,
        showTextView
          ? h('button', {
            key: 'text-trigger',
            type: 'button',
            className: 'dsh-voice-text-trigger',
            'data-dsh-voice-text-open': '',
            'aria-haspopup': 'dialog',
            title: t('textOpenLabel'),
            onClick: () => controller.openText(sessionId),
          }, h(TextGlyph), h('span', null, t('textOpen')))
          : null,
        notice !== null
          ? h('div', { key: 'notice', className: 'dsh-voice-notice', role: 'alert', 'data-dsh-voice-notice': '' },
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
          : null,
        viewerOpen
          ? h(SpeechTextViewer, {
            key: 'text-viewer',
            sessionId,
            controller,
            t,
            state,
            Portal: DocumentPortal,
          })
          : null)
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
