/**
 * Commit summary — browser half.
 *
 * Adds one entry to the left sidebar and one page to the main column. The page
 * shows which session the summary will describe, a single button that produces
 * the line, and a copy-ready result.
 *
 * The button does not talk to a private host API: it runs the plugin's own
 * human command through the shipped `commands` Remote, exactly as typing
 * `/commit-summary` in the chat does. The model has no tool for this, so the
 * summary is produced only when a person asks for it.
 *
 * @module @local/dsh-commit-summary/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-commit-summary',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'commitSummary'
    const PANEL_ID = 'commit-summary'
    const COMMAND_LINE = '/commit-summary'

    const en = {
      panel: 'Commit summary',
      title: 'Commit summary',
      subtitle: 'One short Russian line about this session, ready for a git commit message.',
      sessionLabel: 'Working directory',
      generate: 'Make summary',
      regenerate: 'Make another',
      generating: 'Asking the model…',
      cancel: 'Cancel',
      copy: 'Copy',
      copied: 'Copied',
      selectHint: 'Selected — press Ctrl+C',
      resultTitle: 'Commit subject',
      idle: 'Press the button: the line appears here and is not sent to the model.',
      noSession: 'Open a session first — the summary describes its work.',
      noRemote: 'Command execution is unavailable in this build.',
      noCommand: 'The /commit-summary command is not registered. Reload the page.',
      error: 'The summary failed.',
      manualNote: 'Manual only: this page or /commit-summary in the chat. The model has no tool for it.',
      commandHint: 'The same command with a hint: /commit-summary focus on the plugin.',
      modelNote: 'Each press is one extra model request; the local fallback is used when the model is unavailable.',
      scopeNote: 'Covers the whole session, not only the staged diff.',
      unknownSession: 'The open session could not be resolved.',
      manualTag: 'manual only',
    }

    const ru = {
      panel: 'Описание для коммита',
      title: 'Описание для коммита',
      subtitle: 'Одна короткая строка на русском о работе этой сессии для сообщения коммита.',
      sessionLabel: 'Рабочая папка',
      generate: 'Составить описание',
      regenerate: 'Составить ещё',
      generating: 'Запрашиваю модель…',
      cancel: 'Отмена',
      copy: 'Скопировать',
      copied: 'Скопировано',
      selectHint: 'Выделено — нажмите Ctrl+C',
      resultTitle: 'Заголовок коммита',
      idle: 'Нажмите кнопку — строка появится здесь и не отправится модели.',
      noSession: 'Сначала откройте сессию — описание строится по её работе.',
      noRemote: 'В этой сборке выполнение команд недоступно.',
      noCommand: 'Команда /commit-summary не зарегистрирована. Перезагрузите страницу.',
      error: 'Не удалось составить описание.',
      manualNote: 'Только вручную: эта страница или /commit-summary в чате. У модели нет инструмента для этого.',
      commandHint: 'Та же команда с подсказкой: /commit-summary обрати внимание на плагин.',
      modelNote: 'Каждое нажатие — один дополнительный запрос к модели; если модель недоступна, используется локальный вариант.',
      scopeNote: 'Описание охватывает всю сессию, а не только проиндексированные изменения.',
      unknownSession: 'Не удалось определить открытую сессию.',
      manualTag: 'только вручную',
    }

    const zh = {
      panel: '提交摘要',
      title: '提交摘要',
      subtitle: '用一句简短的俄语概述本会话的工作，可直接用于提交信息。',
      sessionLabel: '工作目录',
      generate: '生成摘要',
      regenerate: '再生成一次',
      generating: '正在请求模型…',
      cancel: '取消',
      copy: '复制',
      copied: '已复制',
      selectHint: '已选中，请按 Ctrl+C',
      resultTitle: '提交标题',
      idle: '点击按钮后，摘要会出现在这里，且不会发送给模型。',
      noSession: '请先打开一个会话——摘要描述它的工作。',
      noRemote: '此构建中无法执行命令。',
      noCommand: '命令 /commit-summary 未注册，请重新加载页面。',
      error: '生成摘要失败。',
      manualNote: '仅手动触发：此页面或聊天中的 /commit-summary。模型没有对应工具。',
      commandHint: '带提示的同一命令：/commit-summary 关注插件。',
      modelNote: '每次点击都是一次额外的模型请求；模型不可用时使用本地备用结果。',
      scopeNote: '摘要覆盖整个会话，而不仅是已暂存的改动。',
      unknownSession: '无法确定当前打开的会话。',
      manualTag: '仅手动',
    }

    const S = {
      page: {
        height: '100%',
        overflowY: 'auto',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        boxSizing: 'border-box',
        padding: '28px clamp(16px, 4vw, 32px) 48px',
        paddingTop: 'calc(28px + var(--dsh-frame-top-clearance, 0px))',
      },
      inner: {
        maxWidth: 720,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      },
      header: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
      },
      mark: {
        flex: 'none',
        width: 40,
        height: 40,
        borderRadius: 12,
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-brand-primary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      },
      title: {
        margin: 0,
        fontSize: 19,
        lineHeight: '26px',
        fontWeight: 600,
      },
      subtitle: {
        margin: '4px 0 0',
        fontSize: 13,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      card: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 12,
        background: 'var(--dsw-alias-bg-layer-1)',
        overflow: 'hidden',
      },
      cardHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '12px 16px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
      },
      cardTitle: {
        margin: 0,
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--dsw-alias-label-secondary)',
      },
      body: {
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      },
      pathRow: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        minWidth: 0,
      },
      label: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
        flex: 'none',
      },
      path: {
        fontSize: 13,
        lineHeight: '18px',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      actions: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
      },
      button: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: 13,
        lineHeight: '18px',
        padding: '7px 14px',
        cursor: 'pointer',
      },
      buttonPrimary: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-brand-primary)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-brand-primary)',
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 600,
        padding: '7px 16px',
        cursor: 'pointer',
      },
      buttonDisabled: {
        opacity: 0.55,
        cursor: 'default',
      },
      status: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      result: {
        margin: 0,
        width: '100%',
        boxSizing: 'border-box',
        resize: 'vertical',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 14,
        lineHeight: '22px',
        padding: '12px 14px',
      },
      note: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      error: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-state-error-primary)',
      },
      empty: {
        margin: 0,
        fontSize: 13,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
        border: '1px dashed var(--dsw-alias-border-l2)',
        borderRadius: 10,
        padding: '14px 16px',
      },
      footer: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      },
      badge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
        fontSize: 11,
        lineHeight: '16px',
        padding: '3px 8px',
        borderRadius: 999,
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      dot: {
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-success-primary)',
      },
    }

    /**
     * Normalize one generated Remote answer.
     *
     * @param {unknown} result - a RemoteResult or a bare value.
     * @returns {any} the value, or undefined for a business failure.
     */
    function unwrap(result) {
      if (result !== null && typeof result === 'object' && 'ok' in result) {
        return result.ok === true ? result.value : undefined
      }
      return result
    }

    /**
     * Build readable text for one failed Remote answer.
     *
     * @param {any} result - the failed RemoteResult.
     * @param {string} fallback - text used when the failure carries no detail.
     * @returns {string} the message to show.
     */
    function failureText(result, fallback) {
      for (const key of ['error', 'failure']) {
        const value = result[key]
        if (value === null || typeof value !== 'object') continue
        if (typeof value.message === 'string' && value.message.length > 0) return value.message
        if (typeof value.code === 'string' && value.code.length > 0) {
          return typeof value.reason === 'string' && value.reason.length > 0 ? `${value.code}: ${value.reason}` : value.code
        }
      }
      return fallback
    }

    /**
     * Read the session bound to the main panel. Selecting this panel unmounts
     * the conversation, so retention may already be released; fall back to the
     * most recently active session that has a working directory.
     *
     * @param {any} snapshot - the sessions snapshot.
     * @returns {any} the session row, or undefined.
     */
    function pickSession(snapshot) {
      if (snapshot === null || typeof snapshot !== 'object') return undefined
      const byId = snapshot.byId !== null && typeof snapshot.byId === 'object' ? snapshot.byId : {}
      const rows = Object.values(byId).filter((row) => row !== null && typeof row === 'object')
      const retained = rows.find((row) => row.retainedBy && (row.retainedBy.mainView || 0) > 0)
      if (retained !== undefined) return retained
      const candidates = rows.filter((row) => typeof row.cwd === 'string' && row.cwd.length > 0)
      if (candidates.length === 0) return undefined
      const stamp = (row) => {
        for (const key of ['updatedAt', 'lastActivityAt', 'lastActivity', 'modifiedAt']) {
          const value = row[key]
          if (typeof value === 'number' && Number.isFinite(value)) return value
          if (typeof value === 'string') {
            const parsed = Date.parse(value)
            if (Number.isFinite(parsed)) return parsed
          }
        }
        return 0
      }
      return candidates.reduce((best, row) => (stamp(row) > stamp(best) ? row : best), candidates[0])
    }

    /**
     * Split a command result into the subject and its explanatory note.
     *
     * @param {string} text - the command result text.
     * @returns {{summary: string, note: string}} the parts.
     */
    function splitResult(text) {
      const lines = String(text).split('\n')
      const summary = (lines[0] || '').trim()
      const rest = lines.slice(1).join(' ').trim()
      const note = rest.replace(/^\(/, '').replace(/\)$/, '').trim()
      return { summary, note }
    }

    /**
     * Build the browser plugin component set for one client context.
     *
     * @param {any} ctx - the Client Cordis context.
     * @returns {Function} the main-panel component.
     */
    function createPanel(ctx) {
      const commandsApi = () => {
        const remote = ctx.remote
        if (remote !== null && typeof remote === 'object') {
          const direct = remote.commands
          if (direct !== null && typeof direct === 'object' && typeof direct.execute === 'function') return direct
        }
        const named = typeof ctx.get === 'function' ? ctx.get('remote.commands') : undefined
        if (named !== null && typeof named === 'object' && typeof named.execute === 'function') return named
        return undefined
      }

      return function CommitSummaryPanel(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
        const sessionsHook = props.useSessions
        const snapshot = typeof sessionsHook === 'function' ? sessionsHook((value) => value) : undefined
        // Freeze the described session on mount: opening this panel unmounts the
        // conversation, so a live lookup could start pointing at another session
        // and leave a result labelled with the wrong folder.
        const [target] = React.useState(() => {
          const row = pickSession(snapshot)
          const rawId = row && (row.id !== undefined ? row.id : row.sessionId)
          return {
            sessionId: typeof rawId === 'string' ? rawId : undefined,
            cwd: row && typeof row.cwd === 'string' && row.cwd.length > 0 ? row.cwd : undefined,
            title: row && typeof row.title === 'string' && row.title.length > 0 ? row.title : undefined,
          }
        })
        const sessionId = target.sessionId
        const cwd = target.cwd
        const [phase, setPhase] = React.useState('idle')
        const [summary, setSummary] = React.useState('')
        const [note, setNote] = React.useState('')
        const [error, setError] = React.useState('')
        const [copyState, setCopyState] = React.useState('idle')
        const running = React.useRef(undefined)
        const resultRef = React.useRef(undefined)

        React.useEffect(() => () => {
          const controller = running.current
          if (controller !== undefined) controller.abort()
        }, [])

        const run = async () => {
          if (sessionId === undefined) {
            setPhase('error')
            setError(t('unknownSession'))
            return
          }
          const commands = commandsApi()
          if (commands === undefined) {
            setPhase('error')
            setError(t('noRemote'))
            return
          }
          if (running.current !== undefined) running.current.abort()
          const controller = new AbortController()
          running.current = controller
          setPhase('running')
          setError('')
          setCopyState('idle')
          try {
            const raw = await commands.execute(sessionId, COMMAND_LINE, [], controller.signal)
            if (controller.signal.aborted) return
            if (raw !== null && typeof raw === 'object' && raw.ok === false) {
              setPhase('error')
              setError(failureText(raw, t('error')))
              return
            }
            const value = unwrap(raw)
            if (value === null || typeof value !== 'object' || value.result === null || typeof value.result !== 'object') {
              setPhase('error')
              setError(t('noCommand'))
              return
            }
            const result = value.result
            if (result.kind === 'error') {
              setPhase('error')
              setError(typeof result.text === 'string' && result.text.length > 0 ? result.text : t('error'))
              return
            }
            const parts = splitResult(typeof result.text === 'string' ? result.text : '')
            setSummary(parts.summary)
            setNote(parts.note)
            setPhase('done')
          } catch (cause) {
            if (controller.signal.aborted) return
            setPhase('error')
            setError(cause && typeof cause.message === 'string' ? cause.message : String(cause))
          }
        }

        const cancel = () => {
          const controller = running.current
          if (controller !== undefined) controller.abort()
          setPhase('idle')
          setError('')
        }

        const copy = async () => {
          if (summary.length === 0) return
          try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
              await navigator.clipboard.writeText(summary)
              setCopyState('copied')
              return
            }
          } catch {
            // A blocked clipboard permission falls through to the selection path.
          }
          const field = resultRef.current
          if (field !== undefined && typeof field.select === 'function') {
            field.select()
            setCopyState('selected')
          }
        }

        const busy = phase === 'running'
        const canRun = sessionId !== undefined && !busy
        const primaryLabel = busy ? t('generating') : (phase === 'done' ? t('regenerate') : t('generate'))
        const copyLabel = copyState === 'copied' ? t('copied') : (copyState === 'selected' ? t('selectHint') : t('copy'))

        const resultBody = (() => {
          if (phase === 'error') return h('p', { style: S.error, role: 'alert' }, error)
          if (phase === 'done') {
            return h('div', { style: S.body },
              h('textarea', {
                ref: resultRef,
                readOnly: true,
                rows: Math.min(8, Math.max(2, Math.ceil(summary.length / 56))),
                value: summary,
                spellCheck: false,
                'aria-label': t('resultTitle'),
                onFocus: (event) => event.currentTarget.select(),
                style: S.result,
              }),
              h('div', { style: S.actions },
                h('button', {
                  type: 'button',
                  style: S.button,
                  onClick: copy,
                  disabled: summary.length === 0,
                }, copyLabel),
                note.length > 0 ? h('span', { style: S.status, role: 'status', 'aria-live': 'polite' }, note) : null,
              ),
            )
          }
          if (busy) {
            return h('div', { style: S.body },
              h('p', { style: S.status, role: 'status', 'aria-live': 'polite' }, t('generating')),
              h('div', { style: S.actions },
                h('button', { type: 'button', style: S.button, onClick: cancel }, t('cancel')),
              ),
            )
          }
          return h('div', { style: S.body }, h('p', { style: S.empty }, t('idle')))
        })()

        return h('div', { style: S.page },
          h('div', { style: S.inner },
            h('header', { style: S.header },
              h('div', { style: S.mark, 'aria-hidden': 'true' }, h(SummaryIcon, { size: 22 })),
              h('div', { style: { minWidth: 0 } },
                h('h1', { style: S.title }, t('title')),
                h('p', { style: S.subtitle }, t('subtitle')),
              ),
            ),
            h('section', { style: S.card },
              h('div', { style: S.cardHead },
                h('h2', { style: S.cardTitle }, t('sessionLabel')),
                h('span', { style: S.badge }, t('manualTag')),
              ),
              h('div', { style: S.body },
                h('div', { style: S.pathRow },
                  h('span', { style: S.path, title: cwd || '' }, cwd || (sessionId === undefined ? '—' : sessionId)),
                ),
                target.title !== undefined ? h('p', { style: S.status }, target.title) : null,
                h('div', { style: S.actions },
                  h('button', {
                    type: 'button',
                    style: canRun ? S.buttonPrimary : { ...S.buttonPrimary, ...S.buttonDisabled },
                    onClick: run,
                    disabled: !canRun,
                  }, primaryLabel),
                ),
                sessionId === undefined ? h('p', { style: S.status }, t('noSession')) : null,
              ),
            ),
            h('section', { style: S.card },
              h('div', { style: S.cardHead },
                h('h2', { style: S.cardTitle }, t('resultTitle')),
                phase === 'done' && summary.length > 0
                  ? h('span', { style: S.status }, `${summary.length}`)
                  : null,
              ),
              resultBody,
            ),
            h('div', { style: S.footer },
              h('p', { style: S.note }, t('manualNote')),
              h('p', { style: S.note }, t('scopeNote')),
              h('p', { style: S.note }, t('commandHint')),
              h('p', { style: S.note }, t('modelNote')),
            ),
          ),
        )
      }
    }

    /**
     * The sidebar glyph: a commit node with a check, drawn in currentColor.
     *
     * @param {{size?: number, active?: boolean}} props - owner-provided presentation props.
     * @returns {any} the SVG element.
     */
    function SummaryIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 20
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: props.active === true ? 2 : 1.7,
        strokeLinecap: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
      h('path', { d: 'M1.8 12h5.6M16.6 12h5.6' }),
      h('circle', { cx: 12, cy: 12, r: 4.8 }),
      h('path', { d: 'M10 12.1l1.4 1.5 2.7-2.9' }))
    }

    /**
     * Register the dictionaries, the sidebar entry and the main page.
     *
     * @param {any} ctx - the Client Cordis context.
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
      }, `commit-summary: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
      addDictionary('zh', zh)
      const t = ctx.locale.bind(NS)
      const Panel = createPanel(ctx)
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, Panel))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 24,
        locale: NS,
        label: () => t('panel'),
      }, SummaryIcon))
    }

    return {
      inject: ['slots', 'locale', 'remote'],
      apply,
    }
  },
})
