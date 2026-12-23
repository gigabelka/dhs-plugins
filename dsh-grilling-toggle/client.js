/**
 * Grilling mode — browser half.
 *
 * Registers one compact switch in the composer tool row, directly after the
 * Russian-English bridge switch. The switch reads and writes the Host-owned
 * per-Session boolean; the Host decides whether the system-prompt instruction
 * is present. This half never folds Session events or changes the prompt.
 *
 * @module @local/dsh-grilling-toggle/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-grilling-toggle',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'grillingToggle'
    const API_BASE = '/api/dsh-grilling-toggle'

    const en = {
      toggleShort: 'grilling',
      toggleAria: 'Enable or disable grilling mode for this session',
      toggleOn: 'Grilling mode is on for this session. The model is instructed to ask one question at a time through DSH answer selectors, wait for each answer, then confirm a shared understanding before acting.',
      toggleOff: 'Grilling mode is off for this session. Click to instruct the model to ask one question at a time through answer selectors until the task is clear.',
      toggleLoading: 'Checking grilling mode…',
      toggleSaving: 'Updating grilling mode…',
      toggleError: 'Could not read or save grilling mode. Click to retry.',
      toggleRetryShort: 'Error · Retry',
    }

    const ru = {
      toggleShort: 'grilling',
      toggleAria: 'Включить или выключить режим grilling для этой сессии',
      toggleOn: 'Режим grilling включён для этой сессии. Модели поручено задавать по одному вопросу через штатные селекторы ответов DSH, ждать каждый ответ и только затем подтверждать общее понимание перед действиями.',
      toggleOff: 'Режим grilling выключен для этой сессии. Нажмите, чтобы модель задавала по одному вопросу через селекторы ответов, пока задача не станет ясной.',
      toggleLoading: 'Проверяю режим grilling…',
      toggleSaving: 'Обновляю режим grilling…',
      toggleError: 'Не удалось прочитать или сохранить режим grilling. Нажмите, чтобы повторить.',
      toggleRetryShort: 'Ошибка · Повторить',
    }

    const S = {
      toggle: {
        appearance: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 26,
        padding: '0 9px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 999,
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        lineHeight: '18px',
        fontFamily: 'inherit',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        flex: 'none',
      },
      toggleOn: {
        borderColor: 'var(--dsw-alias-brand-primary)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-brand-primary)',
      },
      track: {
        position: 'relative',
        width: 20,
        height: 12,
        borderRadius: 999,
        background: 'var(--dsw-alias-border-l2)',
        flex: 'none',
      },
      trackOn: {
        background: 'var(--dsw-alias-state-success-primary)',
      },
      thumb: {
        position: 'absolute',
        top: 2,
        left: 2,
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: 'var(--dsw-alias-bg-base)',
      },
      thumbOn: {
        transform: 'translateX(8px)',
      },
      liveStatus: {
        position: 'absolute',
        width: 1,
        height: 1,
        padding: 0,
        margin: -1,
        overflow: 'hidden',
        clip: 'rect(0, 0, 0, 0)',
        whiteSpace: 'nowrap',
        border: 0,
      },
    }

    /**
     * Make one same-origin JSON request.
     *
     * @param {string} path - endpoint suffix.
     * @param {{method?: string, body?: any, signal?: AbortSignal}} options - request options.
     * @returns {Promise<any>} successful JSON payload.
     */
    async function apiRequest(path, options) {
      let response
      try {
        response = await fetch(`${API_BASE}${path}`, {
          method: options.method ?? 'POST',
          headers: options.body === undefined
            ? { accept: 'application/json' }
            : { accept: 'application/json', 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: options.signal,
        })
      } catch {
        const network = new Error('network')
        network.code = 'NETWORK'
        throw network
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || payload === null || payload.ok !== true) {
        const error = new Error(payload !== null && typeof payload.message === 'string'
          ? payload.message
          : `HTTP ${response.status}`)
        if (payload !== null && typeof payload.code === 'string') error.code = payload.code
        throw error
      }
      return payload
    }

    /** @type {Map<string, any>} */
    const sessionStates = new Map()
    const sessionListeners = new Set()

    /** @param {string} sessionId - Session identity. @returns {any} cached or default state. */
    function sessionState(sessionId) {
      return sessionStates.get(sessionId) ?? {
        status: 'idle',
        enabled: false,
        retry: null,
        retryEnabled: false,
      }
    }

    function notifySessionListeners() {
      for (const listener of [...sessionListeners]) {
        try {
          listener()
        } catch {
          // A listener must not break the shared store.
        }
      }
    }

    /** @param {() => void} listener - redraw callback. @returns {() => void} unsubscribe. */
    function subscribeSession(listener) {
      sessionListeners.add(listener)
      return () => { sessionListeners.delete(listener) }
    }

    /** @param {string} sessionId - Session identity. @param {any} patch - state fields to replace. */
    function storeSessionState(sessionId, patch) {
      sessionStates.set(sessionId, { ...sessionState(sessionId), ...patch })
      notifySessionListeners()
    }

    /**
     * Read one Session's switch from the Host.
     *
     * @param {string} sessionId - Session identity.
     * @param {boolean} [force] - re-read even when a state is already known.
     */
    function loadSessionSwitch(sessionId, force = false) {
      if (typeof sessionId !== 'string' || sessionId === '') return
      const current = sessionStates.get(sessionId)
      if (!force && current !== undefined
        && (current.status === 'loading' || current.status === 'ready' || current.status === 'saving')) return
      storeSessionState(sessionId, { status: 'loading', retry: null, retryEnabled: false })
      apiRequest('/session-state', { method: 'POST', body: { sessionId } }).then((data) => {
        storeSessionState(sessionId, {
          status: 'ready',
          enabled: data.enabled === true,
          retry: null,
          retryEnabled: false,
        })
      }).catch(() => {
        storeSessionState(sessionId, {
          status: 'error',
          enabled: false,
          retry: 'load',
          retryEnabled: false,
        })
      })
    }

    /**
     * Ask the Host to turn grilling mode on or off for one Session.
     *
     * @param {string} sessionId - Session identity.
     * @param {boolean} enabled - desired state.
     */
    function switchSession(sessionId, enabled) {
      const previous = sessionState(sessionId)
      if (previous.status === 'loading' || previous.status === 'saving') return
      storeSessionState(sessionId, { status: 'saving', retry: null, retryEnabled: false })
      apiRequest('/session-enable', {
        method: 'POST',
        body: { sessionId, enabled },
      }).then((data) => {
        storeSessionState(sessionId, {
          status: 'ready',
          enabled: data.enabled === true,
          retry: null,
          retryEnabled: false,
        })
      }).catch(() => {
        storeSessionState(sessionId, {
          status: 'error',
          enabled: previous.enabled === true,
          retry: 'toggle',
          retryEnabled: enabled,
        })
      })
    }

    /**
     * Retry whichever operation failed: the initial read or the desired switch.
     *
     * @param {string} sessionId - Session identity.
     */
    function retrySession(sessionId) {
      const current = sessionState(sessionId)
      if (current.status !== 'error') return
      if (current.retry === 'load') loadSessionSwitch(sessionId, true)
      else switchSession(sessionId, current.retryEnabled === true)
    }

    /**
     * Subscribe one component to the shared per-Session switch store.
     *
     * @param {string} sessionId - Session identity.
     * @returns {any} switch state.
     */
    function useSessionSwitch(sessionId) {
      const [, redraw] = React.useState(0)
      React.useEffect(() => subscribeSession(() => redraw((value) => value + 1)), [sessionId])
      React.useEffect(() => { loadSessionSwitch(sessionId) }, [sessionId])
      return sessionState(sessionId)
    }

    /**
     * The compact switch shown in the composer tool row of every Session.
     * It is off by default for a new Session and persists per Session.
     */
    function ClarificationToggle(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
      const sessionId = props.sessionId
      const state = useSessionSwitch(typeof sessionId === 'string' ? sessionId : '')
      if (typeof sessionId !== 'string' || sessionId === '') return null
      const confirmed = state.status === 'ready' || state.status === 'saving'
      const enabled = confirmed && state.enabled === true
      const busy = state.status === 'idle' || state.status === 'loading' || state.status === 'saving'
      const failed = state.status === 'error'
      const title = failed
        ? t('toggleError')
        : state.status === 'idle' || state.status === 'loading'
          ? t('toggleLoading')
          : state.status === 'saving'
            ? t('toggleSaving')
            : enabled ? t('toggleOn') : t('toggleOff')
      const label = failed ? t('toggleRetryShort') : t('toggleShort')
      const button = h('button', {
        type: 'button',
        role: confirmed ? 'switch' : 'button',
        'aria-checked': confirmed ? enabled : undefined,
        'aria-label': failed ? t('toggleError') : t('toggleAria'),
        'aria-busy': busy ? true : undefined,
        'aria-disabled': !confirmed && !failed ? true : undefined,
        title,
        onClick: () => {
          if (busy) return
          if (failed) retrySession(sessionId)
          else switchSession(sessionId, !enabled)
        },
        'data-grilling-toggle': sessionId,
        'data-grilling-status': state.status,
        style: {
          ...S.toggle,
          ...(enabled ? S.toggleOn : {}),
          ...(busy ? { opacity: 0.6, cursor: 'default' } : {}),
          ...(failed ? { borderColor: 'var(--dsw-alias-state-error-primary)' } : {}),
        },
      },
      h('span', { 'aria-hidden': 'true', style: { ...S.track, ...(enabled ? S.trackOn : {}) } },
        h('span', { style: { ...S.thumb, ...(enabled ? S.thumbOn : {}) } })),
      h('span', null, label))
      return h('span', { style: { display: 'inline-flex', alignItems: 'center' } },
        button,
        h('span', { role: 'status', 'aria-live': 'polite', style: S.liveStatus }, title))
    }

    /**
     * Register the localized dictionaries and the per-Session composer switch.
     * The switch sits immediately after the RU⇄EN bridge entry (order 30).
     */
    function apply(ctx) {
      const addDictionary = (locale, dictionary) => ctx.effect(() => {
        try {
          return ctx.locale.register(NS, locale, dictionary)
        } catch {
          return () => {}
        }
      }, `grilling-toggle: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'grilling-toggle',
        order: 31,
        locale: NS,
        label: () => t('toggleShort'),
      }, ClarificationToggle))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
