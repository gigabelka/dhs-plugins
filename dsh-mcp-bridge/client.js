/**
 * MCP Project Bridge — browser half.
 *
 * Adds one entry to the left sidebar rail and one page to the main column: the
 * MCP servers this project declares in `.mcp.json`, their connection state, and
 * the tools each one publishes to the model.
 *
 * First paint comes from the snapshot the Host injects as
 * `window.__DSH_MCP_BRIDGE__`; after that the page polls the Host's status file
 * through the shipped `workspaceFiles` Remote namespace, so it needs no private
 * RPC of its own.
 *
 * @module @local/dsh-mcp-bridge/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-mcp-bridge',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'mcpBridge'
    const PANEL_ID = 'mcp-bridge'
    const API_BASE = '/api/dsh-mcp-bridge'
    const POLL_MS = 2500
    const MAX_TOOL_ROWS = 60

    const en = {
      panel: 'MCP servers',
      title: 'Project MCP servers',
      subtitle: 'Servers declared in .mcp.json, connected and published to the model.',
      refresh: 'Refresh',
      reading: 'Reading the bridge status…',
      noBridge: 'The MCP bridge host half did not publish a status yet.',
      noSession: 'Open a session for live status; this snapshot was captured at page load.',
      noServers: 'No MCP servers are configured for the open projects.',
      noServersHint: 'Add a .mcp.json with an "mcpServers" object at the project root. The bridge picks it up within a second.',
      project: 'Project',
      serversTitle: 'Servers',
      filesTitle: 'Configuration files',
      warningsTitle: 'Warnings',
      totalsServers: 'servers',
      totalsTools: 'tools',
      ready: 'ready',
      connecting: 'connecting',
      failed: 'failed',
      disabled: 'disabled',
      tools: 'tools',
      hideTools: 'Hide tools',
      showTools: 'Show tools',
      noTools: 'This server published no tools.',
      fileFound: 'read',
      fileMissing: 'not present',
      noteNames: 'Every server tool is callable as mcp__<server>__<tool>, next to the built-in tools.',
      noteReload: 'Editing .mcp.json reconnects the affected servers automatically; a failed server is retried with backoff.',
      noteSecrets: 'Environment values are read from the file at connect time and are never shown here.',
      instructions: 'Server instructions',
      updated: 'updated',
      switchLabel: 'MCP Bridge',
      switchAria: 'Enable or disable the MCP Bridge',
      switchOn: 'MCP Bridge is on. Click to turn it off.',
      switchOff: 'MCP Bridge is off. Click to turn it on.',
      switchLoading: 'Checking the MCP Bridge state…',
      switchSaving: 'Updating the MCP Bridge state…',
      switchError: 'Could not read or save the MCP Bridge state. Click to retry.',
      switchRetry: 'retry',
      statusOn: 'On',
      statusOff: 'Off',
      checkingState: 'Checking the MCP Bridge state…',
      stateError: 'Could not read the MCP Bridge state.',
      disabledTitle: 'MCP Bridge is off',
      disabledHint: 'Turn it on in the sidebar panel menu: ⋯ → MCP Bridge.',
      disabledNote: 'While off, .mcp.json is not read, no MCP servers are connected and no tools are published to the model.',
      statusError: 'Could not read the MCP Bridge status.',
    }

    const ru = {
      panel: 'MCP-серверы',
      title: 'MCP-серверы проекта',
      subtitle: 'Серверы из .mcp.json: подключены и опубликованы модели как инструменты.',
      refresh: 'Обновить',
      reading: 'Читаю состояние моста…',
      noBridge: 'Хост-половина моста ещё не опубликовала состояние.',
      noSession: 'Откройте сессию для живого состояния; это снимок на момент загрузки страницы.',
      noServers: 'Для открытых проектов MCP-серверы не настроены.',
      noServersHint: 'Добавьте .mcp.json с объектом "mcpServers" в корень проекта — мост подхватит его в течение секунды.',
      project: 'Проект',
      serversTitle: 'Серверы',
      filesTitle: 'Файлы конфигурации',
      warningsTitle: 'Предупреждения',
      totalsServers: 'серверов',
      totalsTools: 'инструментов',
      ready: 'готов',
      connecting: 'подключение',
      failed: 'ошибка',
      disabled: 'выключен',
      tools: 'инструментов',
      hideTools: 'Скрыть инструменты',
      showTools: 'Показать инструменты',
      noTools: 'Сервер не опубликовал ни одного инструмента.',
      fileFound: 'прочитан',
      fileMissing: 'нет файла',
      noteNames: 'Каждый инструмент сервера вызывается как mcp__<сервер>__<инструмент>, рядом со встроенными.',
      noteReload: 'Правка .mcp.json переподключает затронутые серверы автоматически; упавший сервер повторяется с задержкой.',
      noteSecrets: 'Значения окружения читаются из файла при подключении и здесь не показываются.',
      instructions: 'Инструкции сервера',
      updated: 'обновлено',
      switchLabel: 'Мост MCP',
      switchAria: 'Включить или выключить мост MCP',
      switchOn: 'Мост MCP включён. Нажмите, чтобы выключить.',
      switchOff: 'Мост MCP выключен. Нажмите, чтобы включить.',
      switchLoading: 'Проверяю состояние моста MCP…',
      switchSaving: 'Сохраняю состояние моста MCP…',
      switchError: 'Не удалось прочитать или сохранить состояние моста MCP. Нажмите, чтобы повторить.',
      switchRetry: 'повторить',
      statusOn: 'Включён',
      statusOff: 'Выключен',
      checkingState: 'Проверяю состояние моста MCP…',
      stateError: 'Не удалось прочитать состояние моста MCP.',
      disabledTitle: 'Мост MCP выключен',
      disabledHint: 'Включите его в меню панелей боковой колонки: ⋯ → Мост MCP.',
      disabledNote: 'Пока мост выключен, .mcp.json не читается, MCP-серверы не подключаются и их инструменты не публикуются модели.',
      statusError: 'Не удалось прочитать состояние моста MCP.',
    }

    const zh = {
      panel: 'MCP 服务器',
      title: '项目 MCP 服务器',
      subtitle: '.mcp.json 中声明的服务器：已连接并作为工具提供给模型。',
      refresh: '刷新',
      reading: '正在读取桥接状态…',
      noBridge: '桥接的宿主部分尚未发布状态。',
      noSession: '打开会话可获取实时状态；当前为页面加载时的快照。',
      noServers: '当前项目未配置 MCP 服务器。',
      noServersHint: '在项目根目录添加包含 "mcpServers" 对象的 .mcp.json，桥接会在一秒内接住它。',
      project: '项目',
      serversTitle: '服务器',
      filesTitle: '配置文件',
      warningsTitle: '警告',
      totalsServers: '个服务器',
      totalsTools: '个工具',
      ready: '就绪',
      connecting: '连接中',
      failed: '失败',
      disabled: '已停用',
      tools: '个工具',
      hideTools: '隐藏工具',
      showTools: '显示工具',
      noTools: '该服务器没有提供工具。',
      fileFound: '已读取',
      fileMissing: '不存在',
      noteNames: '每个服务器工具都以 mcp__<服务器>__<工具> 的形式与内置工具并列调用。',
      noteReload: '修改 .mcp.json 会自动重连受影响的服务器；失败的服务器会按退避重试。',
      noteSecrets: '环境变量在连接时从文件读取，这里不会显示。',
      instructions: '服务器指令',
      updated: '更新于',
      switchLabel: 'MCP 桥',
      switchAria: '启用或停用 MCP 桥',
      switchOn: 'MCP 桥已启用。点击停用。',
      switchOff: 'MCP 桥已停用。点击启用。',
      switchLoading: '正在检查 MCP 桥状态…',
      switchSaving: '正在更新 MCP 桥状态…',
      switchError: '无法读取或保存 MCP 桥状态。点击重试。',
      switchRetry: '重试',
      statusOn: '已启用',
      statusOff: '已停用',
      checkingState: '正在检查 MCP 桥状态…',
      stateError: '无法读取 MCP 桥状态。',
      disabledTitle: 'MCP 桥已停用',
      disabledHint: '可在侧边面板菜单中启用：⋯ → MCP 桥。',
      disabledNote: '停用期间，不会读取 .mcp.json，不会连接 MCP 服务器，也不会向模型提供工具。',
      statusError: '无法读取 MCP 桥状态。',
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
      inner: { maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 },
      header: { display: 'flex', alignItems: 'flex-start', gap: 14 },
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
      title: { margin: 0, fontSize: 19, lineHeight: '26px', fontWeight: 600, letterSpacing: '-0.01em' },
      subtitle: { margin: '3px 0 0', fontSize: 13, lineHeight: '19px', color: 'var(--dsw-alias-label-secondary)' },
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
      toolbarText: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
      toolbarLabel: {
        fontSize: 11,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-secondary)',
      },
      toolbarValue: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        lineHeight: '18px',
        overflowWrap: 'anywhere',
      },
      toolbarRight: { display: 'flex', alignItems: 'center', gap: 10, flex: '0 0 auto' },
      counter: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
      button: {
        appearance: 'none',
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
      cardMeta: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
      row: {
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '11px 16px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
      },
      rowHead: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 },
      dot: { width: 7, height: 7, borderRadius: '50%', flex: '0 0 auto' },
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
      tag: {
        flex: '0 0 auto',
        fontSize: 11,
        lineHeight: '16px',
        padding: '0 6px',
        borderRadius: 5,
        border: '1px solid var(--dsw-alias-border-l1)',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
      },
      statusText: { flex: '0 0 auto', fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
      toggle: {
        appearance: 'none',
        flex: '0 0 auto',
        border: 'none',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        font: 'inherit',
        fontSize: 12,
        padding: '0 2px',
        cursor: 'pointer',
      },
      error: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-state-error-primary)',
        overflowWrap: 'anywhere',
      },
      note: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)', margin: 0 },
      toolRow: {
        display: 'flex',
        gap: 8,
        padding: '5px 0 5px 15px',
        fontSize: 12,
        lineHeight: '18px',
        minWidth: 0,
      },
      toolName: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        color: 'var(--dsw-alias-label-primary)',
        whiteSpace: 'nowrap',
      },
      toolDesc: {
        flex: '1 1 auto',
        minWidth: 0,
        color: 'var(--dsw-alias-label-secondary)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      toolList: { display: 'flex', flexDirection: 'column', padding: '2px 0 6px' },
      fileRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderTop: '1px solid var(--dsw-alias-border-l1)' },
      filePath: {
        flex: '1 1 auto',
        minWidth: 0,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      warnRow: {
        padding: '8px 16px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-state-warn-primary)',
        overflowWrap: 'anywhere',
      },
      mute: { padding: '12px 16px', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      empty: { display: 'flex', flexDirection: 'column', gap: 8, padding: '16px' },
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
     * Make one same-origin JSON request to the bridge endpoints.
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
    function createPanel() {
      return function McpBridgePanel(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
        const bridge = useBridgeState()
        const bridgeReady = bridge.status === 'ready'
        const enabled = bridgeReady && bridge.enabled === true
        const [live, setLive] = React.useState(undefined)
        const [statusError, setStatusError] = React.useState(false)
        const [nonce, setNonce] = React.useState(0)
        const [expanded, setExpanded] = React.useState({})
        const data = live

        React.useEffect(() => {
          if (!enabled) return undefined
          let cancelled = false
          const controller = new AbortController()
          const tick = () => {
            apiRequest('/status', { method: 'POST', body: {}, signal: controller.signal }).then((value) => {
              if (cancelled) return
              setStatusError(false)
              if (value.snapshot !== null && typeof value.snapshot === 'object') setLive(value.snapshot)
            }).catch(() => {
              if (!cancelled) setStatusError(true)
            })
          }
          tick()
          const timer = setInterval(tick, POLL_MS)
          return () => {
            cancelled = true
            controller.abort()
            clearInterval(timer)
          }
        }, [enabled, nonce])

        const totals = data !== null && typeof data === 'object' && data.totals !== null && typeof data.totals === 'object'
          ? data.totals
          : undefined
        const servers = data !== null && typeof data === 'object' && Array.isArray(data.servers) ? data.servers : []
        const files = data !== null && typeof data === 'object' && Array.isArray(data.files) ? data.files : []
        const warnings = data !== null && typeof data === 'object' && Array.isArray(data.warnings) ? data.warnings : []
        const projectDirs = data !== null && typeof data === 'object' && Array.isArray(data.projectDirs) ? data.projectDirs : []
        const configuredDirs = files
          .filter((file) => file !== null && typeof file === 'object' && file.exists === true && typeof file.path === 'string')
          .map((file) => String(file.path).replace(/[\\/][^\\/]+$/, '').toLowerCase())
        const primaryProject = projectDirs.find((dir) => typeof dir === 'string'
          && configuredDirs.includes(dir.toLowerCase())) ?? projectDirs[0]

        const dotFor = (server) => {
          if (server.status === 'ready') return { ...S.dot, background: 'var(--dsw-alias-state-success-primary)' }
          if (server.status === 'error') return { ...S.dot, background: 'var(--dsw-alias-state-error-primary)' }
          if (server.status === 'connecting') return { ...S.dot, background: 'var(--dsw-alias-state-warn-primary)' }
          return { ...S.dot, background: 'var(--dsw-alias-state-idle-primary)' }
        }

        const statusLabel = (status) => {
          if (status === 'ready') return t('ready')
          if (status === 'connecting') return t('connecting')
          if (status === 'error') return t('failed')
          if (status === 'disabled') return t('disabled')
          return t('connecting')
        }

        const renderServer = (server) => {
          const name = typeof server.name === 'string' ? server.name : 'server'
          const open = expanded[name] === true
          const tools = Array.isArray(server.tools) ? server.tools.slice(0, MAX_TOOL_ROWS) : []
          return h('div', { key: `server-${name}`, style: S.row },
            h('div', { style: S.rowHead },
              h('span', { style: dotFor(server), 'aria-hidden': 'true' }),
              h('span', { style: S.rowName, title: name }, name),
              h('span', { style: S.tag }, server.transport === 'http' ? 'http' : 'stdio'),
              h('span', { style: S.statusText }, statusLabel(server.status)),
              h('button', {
                type: 'button',
                style: S.toggle,
                onClick: () => setExpanded((previous) => ({ ...previous, [name]: !open })),
                'aria-expanded': open,
              }, `${server.toolCount || 0} ${t('tools')} ${open ? '▴' : '▾'}`),
            ),
            server.error !== undefined && server.error !== null && String(server.error).length > 0
              ? h('div', { style: S.error }, String(server.error))
              : null,
            open
              ? h('div', { style: S.toolList },
                tools.length === 0
                  ? h('div', { style: S.mute }, t('noTools'))
                  : tools.map((tool) => h('div', { key: `tool-${tool.name}`, style: S.toolRow },
                    h('span', { style: S.toolName }, tool.name),
                    typeof tool.description === 'string' && tool.description.length > 0
                      ? h('span', { style: S.toolDesc, title: tool.description }, tool.description)
                      : null,
                  )),
                server.toolCount > tools.length
                  ? h('div', { style: { ...S.mute, padding: '4px 0 0 15px' } }, `… ${server.toolCount - tools.length}`)
                  : null,
              )
              : null,
          )
        }

        const serversBody = (() => {
          if (data === undefined) {
            return h('div', { style: S.mute }, statusError ? t('statusError') : t('reading'))
          }
          if (servers.length === 0) {
            return h('div', { style: S.empty },
              h('div', { style: S.note }, t('noServers')),
              h('div', { style: S.note }, t('noServersHint')),
            )
          }
          return servers.map(renderServer)
        })()

        const header = h('header', { style: S.header },
          h('div', { style: S.mark, 'aria-hidden': 'true' }, h(McpMark, { size: 22 })),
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
              h('section', { style: S.card, 'data-mcp-bridge': bridge.status }, notice),
            ),
          )
        }

        return h('div', { style: S.page },
          h('div', { style: S.inner },
            header,
            h('div', { style: S.toolbar },
              h('div', { style: S.toolbarText },
                h('span', { style: S.toolbarLabel }, t('project')),
                h('span', { style: S.toolbarValue, title: projectDirs.join('\n') }, primaryProject || '—'),
              ),
              h('div', { style: S.toolbarRight },
                totals !== undefined
                  ? h('span', { style: S.counter }, `${totals.ready || 0}/${totals.servers || 0} · ${totals.tools || 0} ${t('totalsTools')}`)
                  : null,
                h('button', {
                  type: 'button',
                  style: S.button,
                  onClick: () => setNonce((value) => value + 1),
                }, t('refresh')),
              ),
            ),
            h('section', { style: S.card },
              h('div', { style: S.cardHead },
                h('h2', { style: S.cardTitle }, t('serversTitle')),
                totals !== undefined
                  ? h('span', { style: S.cardMeta }, `${totals.servers || 0} ${t('totalsServers')}`)
                  : null,
              ),
              serversBody,
            ),
            files.length > 0
              ? h('section', { style: S.card },
                h('div', { style: S.cardHead }, h('h2', { style: S.cardTitle }, t('filesTitle'))),
                files.map((file) => h('div', { key: `file-${file.path}`, style: S.fileRow },
                  h('span', { style: S.tag }, file.exists === true ? t('fileFound') : t('fileMissing')),
                  h('span', { style: S.filePath, title: file.path }, file.path),
                )),
              )
              : null,
            warnings.length > 0
              ? h('section', { style: S.card },
                h('div', { style: S.cardHead }, h('h2', { style: S.cardTitle }, t('warningsTitle'))),
                warnings.map((warning, index) => h('div', { key: `warning-${index}`, style: S.warnRow }, String(warning))),
              )
              : null,
            h('p', { style: S.note }, t('noteNames')),
            h('p', { style: S.note }, t('noteReload')),
            h('p', { style: S.note }, t('noteSecrets')),
          ),
        )
      }
    }

    /**
     * The left-sidebar glyph: one hub linked to three leaves.
     *
     * @param {{size?: number, active?: boolean}} props - owner-provided presentation props.
     * @returns {any} the SVG element.
     */
    function McpMark(props) {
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
        h('path', { d: 'M12 12 5.6 6.4M12 12l6.4-5.6M12 12v7' }),
      ),
      h('circle', { cx: 12, cy: 12, r: 2.4, fill: 'currentColor' }),
      h('circle', { cx: 5.2, cy: 5.8, r: 1.7, stroke: 'currentColor', strokeWidth, fill: 'none' }),
      h('circle', { cx: 18.8, cy: 5.8, r: 1.7, stroke: 'currentColor', strokeWidth, fill: 'none' }),
      h('circle', { cx: 12, cy: 19.4, r: 1.7, stroke: 'currentColor', strokeWidth, fill: 'none' }))
    }

    /**
     * The compact global switch shown in the sidebar panel list's More menu.
     * It is the only control that enables or disables the MCP Bridge.
     *
     * @param {any} props - owner share, including the localized `t`.
     * @returns {any} the switch row.
     */
    function McpBridgeSwitch(props) {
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
        'data-mcp-bridge-switch': state.status,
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
      }, `mcp-bridge: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
      addDictionary('zh', zh)
      const t = ctx.locale.bind(NS)
      const Panel = createPanel()
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, Panel))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 30,
        locale: NS,
        label: () => t('panel'),
      }, McpMark))
      ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
        name: 'sidebar.panellist.actions',
        id: 'mcp-bridge-switch',
        order: 110,
        locale: NS,
        label: () => t('switchLabel'),
      }, McpBridgeSwitch))
    }

    return {
      inject: ['slots', 'locale', 'remote'],
      apply,
    }
  },
})
