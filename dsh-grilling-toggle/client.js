/**
 * Grilling mode — browser half.
 *
 * Registers one compact icon button in the composer tool row, directly
 * after the Russian-English bridge icon. The button reads and writes the
 * Host-owned per-Session boolean; the Host decides whether the system-prompt
 * instruction is present. This half never folds Session events or changes the
 * prompt.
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
      toggleTipOn: 'grilling · on. Click to turn off.',
      toggleTipOff: 'grilling · off. Click to turn on.',
      toggleTipLoading: 'grilling · checking…',
      toggleTipSaving: 'grilling · saving…',
      toggleTipError: 'grilling · error. Click to retry.',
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
      toggleTipOn: 'grilling · включён. Нажмите, чтобы выключить.',
      toggleTipOff: 'grilling · выключен. Нажмите, чтобы включить.',
      toggleTipLoading: 'grilling · проверяю…',
      toggleTipSaving: 'grilling · сохраняю…',
      toggleTipError: 'grilling · ошибка. Нажмите, чтобы повторить.',
    }

    const S = {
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

    // Same compact icon button and tooltip language as dsh-voice-dialog:
    // a 28px hit target, an 18px thin outline glyph and host theme tokens.
    // The styles stay local because client plugins are standalone.
    const ICON_CSS = `
      .dsh-grilling-icon-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }
      .dsh-grilling-icon {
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
        font: inherit;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease;
      }
      .dsh-grilling-icon svg {
        display: block;
        flex: none;
        width: 18px;
        height: 18px;
      }
      @media (hover: hover) {
        .dsh-grilling-icon:hover:not(:disabled):not([aria-disabled='true']) {
          background: var(--dsw-alias-interactive-bg-hover);
        }
      }
      .dsh-grilling-icon:active:not(:disabled):not([aria-disabled='true']) {
        background: var(--dsw-alias-interactive-bg-active);
      }
      .dsh-grilling-icon:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 2px;
      }
      .dsh-grilling-icon[data-active='true'] {
        color: var(--dsw-alias-state-business-primary);
      }
      .dsh-grilling-icon[data-error='true'] {
        color: var(--dsw-alias-state-error-primary);
      }
      .dsh-grilling-icon[data-busy='true'] {
        opacity: 0.6;
        cursor: default;
      }
      .dsh-grilling-icon::after {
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
      .dsh-grilling-icon[data-active='true']::after {
        display: block;
      }
      .dsh-grilling-icon[data-busy='true']::after {
        display: block;
        border: 1.5px solid currentColor;
        background: transparent;
      }
      .dsh-grilling-tooltip {
        position: absolute;
        left: 0;
        bottom: calc(100% + 8px);
        z-index: 100;
        box-sizing: border-box;
        width: max-content;
        max-width: min(240px, calc(100vw - 24px));
        padding: 4px 8px;
        border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-tooltip-bg);
        color: var(--dsw-alias-tooltip-label);
        font-family: var(--dsw-font-family, inherit);
        font-size: 12px;
        line-height: 18px;
        font-weight: 400;
        text-align: left;
        white-space: normal;
        overflow-wrap: break-word;
        pointer-events: none;
        opacity: 0;
        visibility: hidden;
        transform: translateY(4px);
        transition: opacity 120ms ease, transform 120ms ease;
      }
      .dsh-grilling-icon-wrap:hover .dsh-grilling-tooltip,
      .dsh-grilling-icon:focus-visible + .dsh-grilling-tooltip {
        opacity: 1;
        visibility: visible;
        transform: translateY(0);
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-grilling-icon,
        .dsh-grilling-tooltip {
          transition: none;
        }
      }
    `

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

    /** Speech bubble with a question mark, drawn like the voice-dialog glyph. */
    function GrillingGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 18,
        height: 18,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.15,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        vectorEffect: 'non-scaling-stroke',
        d: 'M4.6 10.5v2.15c0 .45.54.68.87.37L8.1 10.5',
      }),
      h('rect', {
        x: 1.75,
        y: 2.25,
        width: 12.5,
        height: 8.25,
        rx: 1.9,
        vectorEffect: 'non-scaling-stroke',
      }),
      h('path', {
        vectorEffect: 'non-scaling-stroke',
        d: 'M6.5 5.25a1.55 1.55 0 1 1 2.33 1.34c-.54.33-.86.78-.86 1.34',
      }),
      h('circle', { cx: 7.97, cy: 9.05, r: 0.55, fill: 'currentColor', stroke: 'none' }))
    }

    /**
     * The compact grilling toggle in the composer tool row.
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
      const tooltip = failed
        ? t('toggleTipError')
        : state.status === 'idle' || state.status === 'loading'
          ? t('toggleTipLoading')
          : state.status === 'saving'
            ? t('toggleTipSaving')
            : enabled ? t('toggleTipOn') : t('toggleTipOff')
      const liveText = failed
        ? t('toggleError')
        : state.status === 'idle' || state.status === 'loading'
          ? t('toggleLoading')
          : state.status === 'saving'
            ? t('toggleSaving')
            : enabled ? t('toggleOn') : t('toggleOff')
      const tipId = `dsh-grilling-tip-${sessionId.replace(/[^A-Za-z0-9_-]/g, '')}`
      const button = h('button', {
        type: 'button',
        role: confirmed ? 'switch' : 'button',
        'aria-checked': confirmed ? enabled : undefined,
        'aria-label': failed ? t('toggleError') : t('toggleAria'),
        'aria-describedby': tipId,
        'aria-busy': busy ? true : undefined,
        'aria-disabled': !confirmed && !failed ? true : undefined,
        onMouseDown: (event) => event.preventDefault(),
        onClick: () => {
          if (busy) return
          if (failed) retrySession(sessionId)
          else switchSession(sessionId, !enabled)
        },
        'data-grilling-toggle': sessionId,
        'data-grilling-status': state.status,
        'data-active': enabled ? 'true' : 'false',
        'data-busy': busy ? 'true' : 'false',
        'data-error': failed ? 'true' : 'false',
        className: 'dsh-grilling-icon',
      },
      h(GrillingGlyph))
      return h(React.Fragment, null,
        h('style', null, ICON_CSS),
        h('span', { className: 'dsh-grilling-icon-wrap' },
          button,
          h('span', { id: tipId, role: 'tooltip', className: 'dsh-grilling-tooltip' }, tooltip),
          h('span', { role: 'status', 'aria-live': 'polite', style: S.liveStatus }, liveText)))
    }

    /**
     * Register the localized dictionaries and the per-Session grilling icon.
     * The icon sits immediately after the RU⇄EN bridge entry (order 30).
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
