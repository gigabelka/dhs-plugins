/**
 * Claude Project Bridge — browser half.
 *
 * Adds one entry to the left sidebar rail and one page to the main column.
 * The page reports what the session's project contributes from `.claude`:
 * CLAUDE.md, skills and agents. It reads through the shipped `workspaceFiles`
 * Remote namespace for the session currently bound to the main panel, so it
 * never needs a private host RPC.
 *
 * @module @local/dsh-claude-bridge/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-claude-bridge',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'claudeBridge'
    const PANEL_ID = 'claude-bridge'
    const API_BASE = '/api/dsh-claude-bridge'
    const MAX_ROWS = 40
    const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

    const en = {
      panel: 'Claude project',
      title: 'Claude project bridge',
      subtitle: 'Project instructions, agents and skills that this session can use.',
      refresh: 'Rescan',
      scanning: 'Scanning .claude…',
      claudeTitle: 'CLAUDE.md',
      claudeFound: 'Loaded as workspace instructions',
      claudeMissing: 'Not present in the project root',
      skillsTitle: '.claude/skills',
      agentsTitle: '.claude/agents',
      skillsEmpty: 'No project skills found.',
      agentsEmpty: 'No project agents found.',
      noSession: 'Open a session to inspect its project.',
      noFiles: 'Workspace file access is not available in this build.',
      error: 'The project files could not be read.',
      agentsNote: 'Each agent is published to the model as an agent-<name> skill.',
      modelNote: 'The model loads these on demand with the skill tool.',
      pathLabel: 'Working directory',
      countSkills: 'skills',
      countAgents: 'agents',
      source: 'from',
      hiddenTag: 'model-hidden',
      hiddenHint: 'disable-model-invocation: true — kept out of the model catalog.',
      switchLabel: 'Claude Bridge',
      switchAria: 'Enable or disable the Claude Bridge',
      switchOn: 'Claude Bridge is on. Click to turn it off.',
      switchOff: 'Claude Bridge is off. Click to turn it on.',
      switchLoading: 'Checking the Claude Bridge state…',
      switchSaving: 'Updating the Claude Bridge state…',
      switchError: 'Could not read or save the Claude Bridge state. Click to retry.',
      switchRetry: 'retry',
      statusOn: 'On',
      statusOff: 'Off',
      checkingState: 'Checking the Claude Bridge state…',
      stateError: 'Could not read the Claude Bridge state.',
      disabledTitle: 'Claude Bridge is off',
      disabledHint: 'Turn it on in the sidebar panel menu: ⋯ → Claude Bridge.',
      disabledNote: 'While off, project skills and agents from .claude are not published to the model.',
    }

    const ru = {
      panel: 'Проект Claude',
      title: 'Мост проекта Claude',
      subtitle: 'Инструкции, агенты и скиллы проекта, доступные этой сессии.',
      refresh: 'Обновить',
      scanning: 'Сканирую .claude…',
      claudeTitle: 'CLAUDE.md',
      claudeFound: 'Загружен как инструкции рабочей области',
      claudeMissing: 'В корне проекта не найден',
      skillsTitle: '.claude/skills',
      agentsTitle: '.claude/agents',
      skillsEmpty: 'Скиллы проекта не найдены.',
      agentsEmpty: 'Агенты проекта не найдены.',
      noSession: 'Откройте сессию, чтобы увидеть её проект.',
      noFiles: 'Доступ к файлам рабочей области в этой сборке недоступен.',
      error: 'Не удалось прочитать файлы проекта.',
      agentsNote: 'Каждый агент публикуется для модели как скилл agent-<имя>.',
      modelNote: 'Модель загружает их по требованию через инструмент skill.',
      pathLabel: 'Рабочий каталог',
      countSkills: 'скиллов',
      countAgents: 'агентов',
      source: 'из',
      hiddenTag: 'скрыт от модели',
      hiddenHint: 'disable-model-invocation: true — не попадает в каталог модели.',
      switchLabel: 'Мост Claude',
      switchAria: 'Включить или выключить мост Claude',
      switchOn: 'Мост Claude включён. Нажмите, чтобы выключить.',
      switchOff: 'Мост Claude выключен. Нажмите, чтобы включить.',
      switchLoading: 'Проверяю состояние моста Claude…',
      switchSaving: 'Сохраняю состояние моста Claude…',
      switchError: 'Не удалось прочитать или сохранить состояние моста Claude. Нажмите, чтобы повторить.',
      switchRetry: 'повторить',
      statusOn: 'Включён',
      statusOff: 'Выключен',
      checkingState: 'Проверяю состояние моста Claude…',
      stateError: 'Не удалось прочитать состояние моста Claude.',
      disabledTitle: 'Мост Claude выключен',
      disabledHint: 'Включите его в меню панелей боковой колонки: ⋯ → Мост Claude.',
      disabledNote: 'Пока мост выключен, скиллы и агенты проекта из .claude не публикуются модели.',
    }

    const zh = {
      panel: 'Claude 项目',
      title: 'Claude 项目桥',
      subtitle: '本会话可用的项目指令、代理与技能。',
      refresh: '重新扫描',
      scanning: '正在扫描 .claude…',
      claudeTitle: 'CLAUDE.md',
      claudeFound: '已作为工作区指令加载',
      claudeMissing: '项目根目录中不存在',
      skillsTitle: '.claude/skills',
      agentsTitle: '.claude/agents',
      skillsEmpty: '未找到项目技能。',
      agentsEmpty: '未找到项目代理。',
      noSession: '请打开一个会话以查看其项目。',
      noFiles: '此构建中无法访问工作区文件。',
      error: '无法读取项目文件。',
      agentsNote: '每个代理都会以 agent-<名称> 技能的形式提供给模型。',
      modelNote: '模型会通过 skill 工具按需加载这些内容。',
      pathLabel: '工作目录',
      countSkills: '个技能',
      countAgents: '个代理',
      source: '来自',
      hiddenTag: '对模型隐藏',
      hiddenHint: 'disable-model-invocation: true — 不会进入模型目录。',
      switchLabel: 'Claude 桥',
      switchAria: '启用或停用 Claude 桥',
      switchOn: 'Claude 桥已启用。点击停用。',
      switchOff: 'Claude 桥已停用。点击启用。',
      switchLoading: '正在检查 Claude 桥状态…',
      switchSaving: '正在更新 Claude 桥状态…',
      switchError: '无法读取或保存 Claude 桥状态。点击重试。',
      switchRetry: '重试',
      statusOn: '已启用',
      statusOff: '已停用',
      checkingState: '正在检查 Claude 桥状态…',
      stateError: '无法读取 Claude 桥状态。',
      disabledTitle: 'Claude 桥已停用',
      disabledHint: '可在侧边面板菜单中启用：⋯ → Claude 桥。',
      disabledNote: '停用期间，.claude 中的项目技能和代理不会提供给模型。',
    }

    const S = {
      page: {
        height: '100%',
        overflowY: 'auto',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        boxSizing: 'border-box',
        padding: '28px 32px 48px',
      },
      inner: {
        maxWidth: 780,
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
        flex: '0 0 auto',
        width: 40,
        height: 40,
        borderRadius: 11,
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--dsw-alias-brand-primary)',
      },
      title: {
        margin: 0,
        fontSize: 19,
        lineHeight: '26px',
        fontWeight: 600,
        letterSpacing: '-0.01em',
      },
      subtitle: {
        margin: '3px 0 0',
        fontSize: 13,
        lineHeight: '19px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      toolbar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '10px 14px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      pathWrap: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
      },
      pathLabel: {
        fontSize: 11,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-secondary)',
      },
      pathValue: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-primary)',
        overflowWrap: 'anywhere',
      },
      button: {
        appearance: 'none',
        flex: '0 0 auto',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        padding: '5px 12px',
        borderRadius: 8,
        cursor: 'pointer',
      },
      card: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 12,
        background: 'var(--dsw-alias-bg-layer-1)',
        overflow: 'hidden',
      },
      cardHead: {
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: 12,
        padding: '11px 16px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
      },
      cardTitle: {
        margin: 0,
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 600,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      },
      cardMeta: {
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      row: {
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        padding: '10px 16px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
      },
      rowHead: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
      },
      rowName: {
        flex: '1 1 auto',
        minWidth: 0,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 500,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      rowDesc: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      },
      tag: {
        flex: '0 0 auto',
        maxWidth: 260,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontSize: 11,
        lineHeight: '16px',
        padding: '0 6px',
        borderRadius: 5,
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
      },
      tagHidden: {
        flex: '0 0 auto',
        fontSize: 11,
        lineHeight: '16px',
        padding: '0 6px',
        borderRadius: 5,
        border: '1px dashed var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-state-warn-primary)',
      },
      statusRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '12px 16px',
        fontSize: 13,
        lineHeight: '19px',
      },
      dotOk: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-success-primary)',
        flex: '0 0 auto',
      },
      dotIdle: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        background: 'var(--dsw-alias-state-idle-primary)',
        flex: '0 0 auto',
      },
      mute: {
        padding: '12px 16px',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      note: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      errorText: {
        padding: '12px 16px',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-state-error-primary)',
      },
      stateOn: {
        flex: '0 0 auto',
        fontSize: 11,
        lineHeight: '16px',
        padding: '1px 7px',
        borderRadius: 999,
        border: '1px solid var(--dsw-alias-state-success-primary)',
        color: 'var(--dsw-alias-state-success-primary)',
        whiteSpace: 'nowrap',
      },
      stateOff: {
        flex: '0 0 auto',
        fontSize: 11,
        lineHeight: '16px',
        padding: '1px 7px',
        borderRadius: 999,
        border: '1px solid var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      disabledBox: {
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: 16,
      },
      disabledTitle: {
        margin: 0,
        fontSize: 15,
        lineHeight: '22px',
        fontWeight: 600,
      },
      switchButton: {
        appearance: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        width: '100%',
        minWidth: 170,
        padding: '7px 10px',
        border: 'none',
        borderRadius: 8,
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        textAlign: 'left',
        cursor: 'pointer',
      },
      switchLabel: {
        whiteSpace: 'nowrap',
      },
      track: {
        position: 'relative',
        width: 28,
        height: 16,
        borderRadius: 999,
        background: 'var(--dsw-alias-border-l2)',
        flex: 'none',
        transition: 'background 120ms ease',
      },
      trackOn: {
        background: 'var(--dsw-alias-state-success-primary)',
      },
      thumb: {
        position: 'absolute',
        top: 2,
        left: 2,
        width: 12,
        height: 12,
        borderRadius: '50%',
        background: 'var(--dsw-alias-bg-base)',
        transition: 'transform 120ms ease',
      },
      thumbOn: {
        transform: 'translateX(12px)',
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
     * Make one same-origin JSON request to the switch endpoints.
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
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(options.body ?? {}),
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

    /** Shared global switch state for the sidebar row and the page. */
    const bridgeState = {
      status: 'idle',
      enabled: false,
      retry: null,
      retryEnabled: false,
    }
    const bridgeListeners = new Set()

    function notifyBridgeListeners() {
      for (const listener of [...bridgeListeners]) {
        try {
          listener()
        } catch {
          // A listener must not break the shared store.
        }
      }
    }

    /** @param {() => void} listener - redraw callback. @returns {() => void} unsubscribe. */
    function subscribeBridge(listener) {
      bridgeListeners.add(listener)
      return () => { bridgeListeners.delete(listener) }
    }

    /** @param {any} patch - state fields to replace. */
    function storeBridgeState(patch) {
      Object.assign(bridgeState, patch)
      notifyBridgeListeners()
    }

    /**
     * Read the global switch from the Host.
     *
     * @param {boolean} [force] - re-read even when a state is already known or loading.
     */
    function loadBridgeState(force = false) {
      if (bridgeState.status === 'loading' || bridgeState.status === 'saving') return
      if (!force && bridgeState.status === 'ready') return
      storeBridgeState({ status: 'loading', retry: null, retryEnabled: false })
      apiRequest('/state', { method: 'POST', body: {} }).then((data) => {
        storeBridgeState({
          status: 'ready',
          enabled: data.enabled === true,
          retry: null,
          retryEnabled: false,
        })
      }).catch(() => {
        storeBridgeState({
          status: 'error',
          enabled: false,
          retry: 'load',
          retryEnabled: false,
        })
      })
    }

    /**
     * Ask the Host to turn the global bridge switch on or off.
     *
     * @param {boolean} enabled - desired state.
     */
    function switchBridge(enabled) {
      if (bridgeState.status === 'loading' || bridgeState.status === 'saving') return
      const previous = bridgeState.enabled === true
      storeBridgeState({ status: 'saving', retry: null, retryEnabled: false })
      apiRequest('/enable', { method: 'POST', body: { enabled } }).then((data) => {
        storeBridgeState({
          status: 'ready',
          enabled: data.enabled === true,
          retry: null,
          retryEnabled: false,
        })
      }).catch(() => {
        storeBridgeState({
          status: 'error',
          enabled: previous,
          retry: 'toggle',
          retryEnabled: enabled,
        })
      })
    }

    /** Retry whichever operation failed: the initial read or the desired switch. */
    function retryBridge() {
      if (bridgeState.status !== 'error') return
      if (bridgeState.retry === 'load') loadBridgeState(true)
      else switchBridge(bridgeState.retryEnabled === true)
    }

    /**
     * Subscribe one component to the shared global switch store.
     *
     * @returns {any} bridge state.
     */
    function useBridgeState() {
      const [, redraw] = React.useState(0)
      React.useEffect(() => {
        const unsubscribe = subscribeBridge(() => redraw((value) => value + 1))
        loadBridgeState(true)
        return unsubscribe
      }, [])
      return bridgeState
    }

    /**
     * Join one workspace path segment with forward slashes, matching the
     * workspace-path grammar used on both sides of the wire.
     *
     * @param {string} base - absolute directory.
     * @param {string} name - child name.
     * @returns {string} the joined path.
     */
    function joinPath(base, name) {
      return `${base.replace(/[\\/]+$/, '').replace(/\\/g, '/')}/${name}`
    }

    /**
     * Read the flat YAML frontmatter subset Claude files use.
     *
     * @param {string} text - complete file text.
     * @returns {{data: Record<string, string>, body: string}} frontmatter and body.
     */
    function parseFrontmatter(text) {
      if (typeof text !== 'string' || text.length === 0) return { data: {}, body: '' }
      const source = text.replace(/^\uFEFF/, '')
      const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
      if (match === null) return { data: {}, body: source }
      const data = {}
      for (const line of match[1].split(/\r?\n/)) {
        if (line.length === 0 || /^[ \t]/.test(line) || line.trimStart().startsWith('#')) continue
        const separator = line.indexOf(':')
        if (separator <= 0) continue
        const key = line.slice(0, separator).trim()
        let value = line.slice(separator + 1).trim()
        if (value.length === 0) continue
        if ((value.startsWith('"') && value.endsWith('"') && value.length > 1)
          || (value.startsWith("'") && value.endsWith("'") && value.length > 1)) {
          value = value.slice(1, -1)
        }
        data[key] = value
      }
      return { data, body: source.slice(match[0].length) }
    }

    /**
     * Take the first meaningful body line as a fallback description.
     *
     * @param {string} body - markdown body.
     * @returns {string} one line, or an empty string.
     */
    function firstLine(body) {
      if (typeof body !== 'string') return ''
      for (const line of body.split(/\r?\n/)) {
        const trimmed = line.replace(/^[#>*\-\s]+/, '').trim()
        if (trimmed.length > 0) return trimmed.length > 240 ? `${trimmed.slice(0, 239)}…` : trimmed
      }
      return ''
    }

    /**
     * Reduce a name to kebab case, mirroring the host half.
     *
     * @param {string} value - raw name.
     * @returns {string} the kebab-case name, possibly empty.
     */
    function normalizeName(value) {
      if (typeof value !== 'string') return ''
      return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
    }

    /**
     * Read the session bound to the main panel, falling back to the first
     * catalogued session that carries a working directory.
     *
     * @param {any} snapshot - the sessions snapshot.
     * @returns {any} the session row, or undefined.
     */
    function pickSession(snapshot) {
      if (snapshot === null || typeof snapshot !== 'object') return undefined
      const byId = snapshot.byId !== null && typeof snapshot.byId === 'object' ? snapshot.byId : {}
      const rows = Object.values(byId)
      const retained = rows.find((row) => row && typeof row === 'object'
        && row.retainedBy && (row.retainedBy.mainView || 0) > 0)
      if (retained !== undefined) return retained
      const ordered = Array.isArray(snapshot.ids) ? snapshot.ids : Object.keys(byId)
      for (const id of ordered) {
        const row = byId[id]
        if (row && typeof row.cwd === 'string' && row.cwd.length > 0) return row
      }
      return rows.find((row) => row && typeof row.cwd === 'string' && row.cwd.length > 0)
    }

    /**
     * Build the browser plugin component set for one client context.
     *
     * @param {any} ctx - the Client Cordis context.
     * @returns {Function} the main-panel component.
     */
    function createPanel(ctx) {
      const filesApi = () => {
        const remote = ctx.remote
        if (remote !== null && typeof remote === 'object') {
          const direct = remote.workspaceFiles
          if (direct !== null && typeof direct === 'object' && typeof direct.list === 'function') return direct
        }
        const named = typeof ctx.get === 'function' ? ctx.get('remote.workspaceFiles') : undefined
        if (named !== null && typeof named === 'object' && typeof named.list === 'function') return named
        return undefined
      }

      const listDirectory = async (files, sessionId, path, signal) => {
        try {
          const value = unwrap(await files.list(sessionId, path, signal))
          return value !== null && typeof value === 'object' && Array.isArray(value.entries) ? value.entries : []
        } catch {
          return []
        }
      }

      const readFile = async (files, sessionId, path, signal) => {
        try {
          const value = unwrap(await files.read(sessionId, path, {}, signal))
          return value !== null && typeof value === 'object' && typeof value.text === 'string' ? value.text : ''
        } catch {
          return ''
        }
      }

      const hasFile = async (files, sessionId, path, signal) => {
        try {
          return unwrap(await files.stat(sessionId, path, signal)) !== undefined
        } catch {
          return false
        }
      }

      const collectEntries = async (files, sessionId, root, folder, kind, signal) => {
        const directory = joinPath(joinPath(root, '.claude'), folder)
        const entries = await listDirectory(files, sessionId, directory, signal)
        const picked = entries
          .filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.name === 'string')
          .slice(0, MAX_ROWS)
        const rows = await Promise.all(picked.map(async (entry) => {
          const name = entry.name
          const isDirectory = entry.kind === 'directory' || entry.type === 'directory' || entry.isDirectory === true
          let file
          if (isDirectory) file = joinPath(joinPath(directory, name), 'SKILL.md')
          else if (name.toLowerCase().endsWith('.md')) file = joinPath(directory, name)
          else return undefined
          const text = await readFile(files, sessionId, file, signal)
          const parsed = parseFrontmatter(text)
          const base = normalizeName(parsed.data.name) || normalizeName(name.replace(/\.md$/i, ''))
          if (!KEBAB.test(base)) return undefined
          return {
            name: kind === 'agent' ? `agent-${base}` : base,
            description: (parsed.data.description || firstLine(parsed.body) || '').trim(),
            relative: `.claude/${folder}/${isDirectory ? `${name}/SKILL.md` : name}`,
            modelHidden: kind === 'skill'
              && /^(true|yes|on|1)$/i.test(String(parsed.data['disable-model-invocation'] || '').trim()),
          }
        }))
        return rows.filter((row) => row !== undefined)
      }

      const discover = async (files, sessionId, cwd, signal) => {
        const root = cwd.replace(/[\\/]+$/, '')
        const claudePath = joinPath(root, 'CLAUDE.md')
        const [claudeMd, skills, agents] = await Promise.all([
          hasFile(files, sessionId, claudePath, signal),
          collectEntries(files, sessionId, root, 'skills', 'skill', signal),
          collectEntries(files, sessionId, root, 'agents', 'agent', signal),
        ])
        let claudePreview = ''
        if (claudeMd) {
          const text = await readFile(files, sessionId, claudePath, signal)
          claudePreview = text
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0 && !line.startsWith('#'))
            .slice(0, 2)
            .join(' ')
          if (claudePreview.length > 240) claudePreview = `${claudePreview.slice(0, 239)}…`
        }
        return { claudeMd, claudePreview, skills, agents }
      }

      return function ClaudeBridgePanel(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
        const bridge = useBridgeState()
        const bridgeReady = bridge.status === 'ready'
        const enabled = bridgeReady && bridge.enabled === true
        const sessionsHook = props.useSessions
        const snapshot = typeof sessionsHook === 'function' ? sessionsHook((value) => value) : undefined
        const session = pickSession(snapshot)
        const rawId = session && (session.id !== undefined ? session.id : session.sessionId)
        const sessionId = typeof rawId === 'string' ? rawId : undefined
        const cwd = session && typeof session.cwd === 'string' && session.cwd.length > 0 ? session.cwd : undefined
        const [nonce, setNonce] = React.useState(0)
        const [scan, setScan] = React.useState({
          status: 'idle',
          cwd: undefined,
          claudeMd: false,
          claudePreview: '',
          skills: [],
          agents: [],
          error: '',
        })

        React.useEffect(() => {
          if (!enabled) return undefined
          if (sessionId === undefined || cwd === undefined) {
            setScan({ status: 'no-session', cwd: undefined, claudeMd: false, claudePreview: '', skills: [], agents: [], error: '' })
            return undefined
          }
          const files = filesApi()
          if (files === undefined) {
            setScan({ status: 'no-files', cwd, claudeMd: false, claudePreview: '', skills: [], agents: [], error: '' })
            return undefined
          }
          let cancelled = false
          const controller = new AbortController()
          setScan((previous) => ({ ...previous, status: 'loading', cwd }))
          discover(files, sessionId, cwd, controller.signal).then((result) => {
            if (cancelled) return
            setScan({ status: 'ready', cwd, error: '', ...result })
          }).catch((error) => {
            if (cancelled) return
            setScan({
              status: 'error',
              cwd,
              claudeMd: false,
              claudePreview: '',
              skills: [],
              agents: [],
              error: error && typeof error.message === 'string' ? error.message : String(error),
            })
          })
          return () => {
            cancelled = true
            controller.abort()
          }
        }, [sessionId, cwd, nonce, enabled])

        const statusLine = (() => {
          if (scan.status === 'loading') return en.scanning
          if (scan.status === 'no-session') return t('noSession')
          if (scan.status === 'no-files') return t('noFiles')
          if (scan.status === 'error') return t('error')
          return undefined
        })()

        const renderRows = (rows, empty, prefix) => {
          if (scan.status === 'loading') return h('div', { style: S.mute }, t('scanning'))
          if (rows.length === 0) return h('div', { style: S.mute }, empty)
          return rows.map((row) => h('div', { key: `${prefix}-${row.name}`, style: S.row },
            h('div', { style: S.rowHead },
              h('span', { style: S.rowName, title: row.name }, row.name),
              h('span', { style: S.tag, title: row.relative }, row.relative),
              row.modelHidden === true
                ? h('span', { style: S.tagHidden, title: t('hiddenHint') }, t('hiddenTag'))
                : null,
            ),
            row.description.length > 0
              ? h('div', { style: S.rowDesc }, row.description)
              : null,
          ))
        }

        const card = (title, meta, body) => h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('h2', { style: S.cardTitle }, title),
            meta !== undefined ? h('span', { style: S.cardMeta }, meta) : null,
          ),
          body,
        )

        const claudeBody = scan.status === 'ready'
          ? h('div', null,
            h('div', { style: S.statusRow },
              h('span', { style: scan.claudeMd ? S.dotOk : S.dotIdle, 'aria-hidden': 'true' }),
              h('span', null, scan.claudeMd ? t('claudeFound') : t('claudeMissing')),
            ),
            scan.claudePreview.length > 0
              ? h('div', { style: { ...S.rowDesc, padding: '0 16px 13px' }, title: scan.claudePreview }, scan.claudePreview)
              : null,
          )
          : h('div', { style: S.mute }, t('scanning'))

        const header = h('header', { style: S.header },
          h('div', { style: S.mark, 'aria-hidden': 'true' }, h(ClaudeMark, { size: 22 })),
          h('div', { style: { minWidth: 0 } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
              h('h1', { style: S.title }, t('title')),
              bridgeReady
                ? h('span', { style: enabled ? S.stateOn : S.stateOff }, enabled ? t('statusOn') : t('statusOff'))
                : null,
            ),
            h('p', { style: S.subtitle }, t('subtitle')),
          ),
        )

        if (!enabled) {
          let notice
          if (bridge.status === 'error') {
            notice = h('div', { style: S.disabledBox },
              h('h2', { style: S.disabledTitle }, t('stateError')),
            )
          } else if (!bridgeReady) {
            notice = h('div', { style: S.disabledBox }, h('p', { style: S.note }, t('checkingState')))
          } else {
            notice = h('div', { style: S.disabledBox },
              h('h2', { style: S.disabledTitle }, t('disabledTitle')),
              h('p', { style: S.note }, t('disabledHint')),
              h('p', { style: S.note }, t('disabledNote')),
            )
          }
          return h('div', { style: S.page },
            h('div', { style: S.inner },
              header,
              h('section', { style: S.card, 'data-claude-bridge': bridge.status }, notice),
            ),
          )
        }

        return h('div', { style: S.page },
          h('div', { style: S.inner },
            header,
            h('div', { style: S.toolbar },
              h('div', { style: S.pathWrap },
                h('span', { style: S.pathLabel }, t('pathLabel')),
                h('span', { style: S.pathValue, title: scan.cwd || cwd || '' }, scan.cwd || cwd || '—'),
              ),
              h('button', {
                type: 'button',
                style: S.button,
                onClick: () => setNonce((value) => value + 1),
                disabled: scan.status === 'loading',
              }, t('refresh')),
            ),
            statusLine !== undefined
              ? h('div', { style: S.card }, h('div', { style: S.statusRow },
                h('span', { style: S.dotIdle, 'aria-hidden': 'true' }),
                h('span', null, statusLine),
                scan.status === 'error' && scan.error.length > 0
                  ? h('span', { style: S.errorText }, scan.error)
                  : null,
              ))
              : null,
            card(t('claudeTitle'), undefined, claudeBody),
            card(t('skillsTitle'), `${scan.skills.length} ${t('countSkills')}`, renderRows(scan.skills, t('skillsEmpty'), 'skill')),
            card(t('agentsTitle'), `${scan.agents.length} ${t('countAgents')}`, renderRows(scan.agents, t('agentsEmpty'), 'agent')),
            h('p', { style: S.note }, t('agentsNote')),
            h('p', { style: S.note }, t('modelNote')),
          ),
        )
      }
    }

    /**
     * The left-sidebar glyph: an eight-ray spark with a solid core.
     *
     * @param {{size?: number, active?: boolean}} props - owner-provided presentation props.
     * @returns {any} the SVG element.
     */
    function ClaudeMark(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 20
      const strokeWidth = props.active === true ? 1.9 : 1.5
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
      },
      h('g', { stroke: 'currentColor', strokeWidth, strokeLinecap: 'round' },
        h('path', { d: 'M12 3.2v17.6M3.2 12h17.6M5.8 5.8l12.4 12.4M18.2 5.8L5.8 18.2' }),
      ),
      h('circle', { cx: 12, cy: 12, r: 2.1, fill: 'currentColor' }))
    }

    /**
     * The compact global switch shown in the sidebar panel list's More menu.
     * It is the only control that enables or disables the Claude Bridge.
     *
     * @param {any} props - owner share, including the localized `t`.
     * @returns {any} the switch row.
     */
    function ClaudeBridgeSwitch(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
      const state = useBridgeState()
      const confirmed = state.status === 'ready' || state.status === 'saving'
      const enabled = confirmed && state.enabled === true
      const busy = state.status === 'idle' || state.status === 'loading' || state.status === 'saving'
      const failed = state.status === 'error'
      const title = failed
        ? t('switchError')
        : state.status === 'idle' || state.status === 'loading'
          ? t('switchLoading')
          : state.status === 'saving'
            ? t('switchSaving')
            : enabled ? t('switchOn') : t('switchOff')
      const label = failed ? `${t('switchLabel')} · ${t('switchRetry')}` : t('switchLabel')
      return h('button', {
        type: 'button',
        role: confirmed ? 'switch' : 'button',
        'aria-checked': confirmed ? enabled : undefined,
        'aria-label': failed ? t('switchError') : t('switchAria'),
        'aria-busy': busy ? true : undefined,
        'aria-disabled': busy ? true : undefined,
        title,
        onClick: () => {
          if (busy) return
          if (failed) retryBridge()
          else switchBridge(!enabled)
        },
        'data-claude-bridge-switch': state.status,
        style: {
          ...S.switchButton,
          ...(busy ? { opacity: 0.6, cursor: 'default' } : {}),
          ...(failed ? { color: 'var(--dsw-alias-state-error-primary)' } : {}),
        },
      },
      h('span', { style: S.switchLabel }, label),
      h('span', { 'aria-hidden': 'true', style: { ...S.track, ...(enabled ? S.trackOn : {}) } },
        h('span', { style: { ...S.thumb, ...(enabled ? S.thumbOn : {}) } })))
    }

    /**
     * Keep a panel failure visible instead of blanking the main column.
     * React error boundaries have to be class components.
     */
    class ClaudeBridgeBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error) {
        try {
          console.error('claude-bridge: panel failed', error)
        } catch {
          // A missing console must not hide the fallback UI.
        }
      }

      render() {
        if (this.state.error !== null && this.state.error !== undefined) {
          const message = this.state.error && typeof this.state.error.message === 'string'
            ? this.state.error.message
            : String(this.state.error)
          return h('div', {
            style: {
              padding: '24px 32px',
              color: 'var(--dsw-alias-state-error-primary)',
              fontSize: 13,
              lineHeight: '20px',
              whiteSpace: 'pre-wrap',
            },
          }, `Claude Bridge panel error: ${message}`)
        }
        return this.props.children
      }
    }

    function withClaudeBridgeBoundary(Component) {
      return function ClaudeBridgeBounded(props) {
        return h(ClaudeBridgeBoundary, null, h(Component, props))
      }
    }

    /**
     * Register the dictionaries, the left-sidebar entry and the main page.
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
      }, `claude-bridge: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
      addDictionary('zh', zh)
      const t = ctx.locale.bind(NS)
      const Panel = withClaudeBridgeBoundary(createPanel(ctx))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, Panel))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 20,
        locale: NS,
        label: () => t('panel'),
      }, ClaudeMark))
      ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
        name: 'sidebar.panellist.actions',
        id: 'claude-bridge-switch',
        order: 100,
        locale: NS,
        label: () => t('switchLabel'),
      }, ClaudeBridgeSwitch))
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.workspaceFiles'],
      apply,
    }
  },
})
