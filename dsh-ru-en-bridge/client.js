/**
 * Russian-English bridge — browser half.
 *
 * Adds one entry to the left sidebar and one page to the main column. The page
 * keeps the visible conversation in Russian, keeps a separate English-only
 * conversation for the main model, shows the raw answer's detected language,
 * and lets the user reveal the original English answer.
 *
 * @module @local/dsh-ru-en-bridge/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-ru-en-bridge',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'ruEnBridge'
    const PANEL_ID = 'ru-en-bridge'
    const API_BASE = '/api/dsh-ru-en-bridge'
    const STORAGE_KEY = 'dsh-ru-en-bridge:v1'
    const MAX_TURNS = 30
    const DEFAULT_MAX_INPUT = 12_000

    const en = {
      panel: 'Russian-English bridge',
      subtitle: 'Russian prompt → English → model answer → Russian translation.',
      enable: 'Translator on',
      disable: 'Translator off',
      toggleAria: 'Enable or disable the translator',
      modelSettings: 'Model settings',
      translatorModel: 'Translator model',
      mainModel: 'Main model',
      modelHint: 'The translator handles Russian and English. The main model receives only English text.',
      catalogLoading: 'Loading models…',
      catalogError: 'Could not load the model list.',
      catalogEmpty: 'No models are available. Configure a model provider in DSH, then retry.',
      modelReplaced: 'A previously selected model is no longer available, so the current default was selected instead.',
      retry: 'Retry',
      newDialog: 'New conversation',
      conversation: 'Conversation',
      clearConfirm: 'Clear this conversation history? The English context will be removed too.',
      placeholder: 'Write your prompt in Russian…',
      send: 'Send',
      stop: 'Stop',
      inputHint: 'Enter sends; Shift+Enter adds a new line.',
      storageNote: 'Settings and history are stored locally in this browser.',
      emptyTitle: 'How it works',
      emptyBody: 'Write your prompt in Russian. The translator first turns it into English, the main model answers in English only, and the answer is translated back into Russian.',
      emptyNote: 'The main model never sees Russian text and has no tools or memory of other chats. This conversation stays in your browser.',
      user: 'You',
      promptForModel: 'Prompt for the main model (EN)',
      rawAnswer: 'Model answer',
      translation: 'Translation',
      lang_en: 'Latin script (likely EN)',
      lang_ru: 'RU',
      lang_mixed: 'mixed',
      lang_other: 'other',
      lang_none: 'no letters',
      translationErrorShort: 'error',
      translationInProgressShort: 'translating',
      showOriginal: 'Original',
      hideOriginal: 'Hide original',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      unexpectedLanguage: 'The answer language was not confirmed as English. This reply will not be added to the English context.',
      unexpectedTranslation: 'The translation is not in Russian — check the result.',
      translationFailed: 'Could not translate the answer. The original text is shown.',
      translationStopped: 'Translation was stopped — the original is shown.',
      promptTranslationFailed: 'The prompt translation was not recognised as English. Rephrase the prompt or try again.',
      alreadyRussian: 'The answer was already in Russian — no translation was needed.',
      truncated: 'The answer reached the length limit and may be incomplete.',
      disabledNotice: 'The translator is off. Turn it on to send prompts.',
      noRoute: 'Choose models in the settings first.',
      networkError: 'Could not reach the plugin page. Try again.',
      unknownError: 'The request failed.',
      phaseInput: 'Translating the prompt into English…',
      phaseAnswer: 'The main model is answering in English…',
      phaseOutput: 'Translating the answer into Russian…',
      pendingHint: 'This can take a little while. You can stop the request.',
      sessionToggleShort: 'RU⇄EN',
      sessionToggleAria: 'Enable or disable the Russian-English bridge for this session',
      sessionToggleOn: 'RU⇄EN bridge is on for this session',
      sessionToggleOff: 'RU⇄EN bridge is off for this session. Click to turn it on.',
      sessionToggleLoading: 'Checking the session bridge state…',
      sessionToggleSaving: 'Updating the session bridge state…',
      sessionToggleError: 'Could not switch the session bridge.',
      sessionTipOn: 'RU⇄EN · on. Click to turn off.',
      sessionTipOff: 'RU⇄EN · off. Click to turn on.',
      sessionTipLoading: 'RU⇄EN · checking…',
      sessionTipSaving: 'RU⇄EN · saving…',
      sessionTipError: 'RU⇄EN · error. Click to retry.',
      originalPromptLabel: 'Original prompt (RU)',
      answerTranslationLabel: 'Russian translation',
      answerTranslationPending: 'Translating the answer into Russian…',
      answerTranslationButton: 'Translate to Russian',
      answerTranslationFailed: 'Could not translate the answer.',
    }

    const ru = {
      panel: 'Переводчик RU ⇄ EN',
      subtitle: 'Русский запрос → английский → ответ модели → перевод на русский.',
      enable: 'Переводчик включён',
      disable: 'Переводчик выключен',
      toggleAria: 'Включить или выключить переводчик',
      modelSettings: 'Настройки моделей',
      translatorModel: 'Модель-переводчик',
      mainModel: 'Основная модель',
      modelHint: 'Переводчик работает с русским и английским текстом. Основная модель получает только английский текст.',
      catalogLoading: 'Загружаю модели…',
      catalogError: 'Не удалось загрузить список моделей.',
      catalogEmpty: 'Нет доступных моделей. Настройте провайдера моделей в DSH и повторите попытку.',
      modelReplaced: 'Ранее выбранная модель больше недоступна — выбрана текущая модель по умолчанию.',
      retry: 'Повторить',
      newDialog: 'Новый диалог',
      conversation: 'Диалог',
      clearConfirm: 'Очистить историю этого диалога? Английский контекст тоже будет удалён.',
      placeholder: 'Напишите запрос по-русски…',
      send: 'Отправить',
      stop: 'Остановить',
      inputHint: 'Enter — отправить, Shift+Enter — новая строка.',
      storageNote: 'Настройки и история хранятся локально в этом браузере.',
      emptyTitle: 'Как это работает',
      emptyBody: 'Напишите запрос по-русски. Переводчик сначала превратит его в английский, основная модель ответит только на английском, а затем ответ будет переведён обратно на русский.',
      emptyNote: 'Основная модель не видит русский текст, не имеет инструментов и не помнит другие чаты. Этот диалог остаётся в вашем браузере.',
      user: 'Вы',
      promptForModel: 'Запрос для основной модели (EN)',
      rawAnswer: 'Ответ модели',
      translation: 'Перевод',
      lang_en: 'латиница (вероятно EN)',
      lang_ru: 'RU',
      lang_mixed: 'смешанный',
      lang_other: 'другой',
      lang_none: 'без букв',
      translationErrorShort: 'ошибка',
      translationInProgressShort: 'идёт перевод',
      showOriginal: 'Оригинал',
      hideOriginal: 'Скрыть оригинал',
      copy: 'Копировать',
      copied: 'Скопировано',
      copyFailed: 'Не удалось скопировать',
      unexpectedLanguage: 'Язык ответа не подтверждён как английский. Такой ответ не будет добавлен в английский контекст.',
      unexpectedTranslation: 'Перевод получился не на русском — проверьте результат.',
      translationFailed: 'Не удалось перевести ответ. Показан оригинальный текст.',
      translationStopped: 'Перевод остановлен — показан оригинал.',
      promptTranslationFailed: 'Перевод запроса не распознан как английский. Переформулируйте запрос или попробуйте ещё раз.',
      alreadyRussian: 'Ответ уже на русском — перевод не потребовался.',
      truncated: 'Ответ достиг лимита длины и может быть неполным.',
      disabledNotice: 'Переводчик выключен. Включите переключатель, чтобы отправлять запросы.',
      noRoute: 'Сначала выберите модели в настройках.',
      networkError: 'Нет связи со страницей плагина. Попробуйте ещё раз.',
      unknownError: 'Запрос не выполнен.',
      phaseInput: 'Перевожу запрос на английский…',
      phaseAnswer: 'Основная модель отвечает на английском…',
      phaseOutput: 'Перевожу ответ на русский…',
      pendingHint: 'Это может занять некоторое время. Запрос можно остановить.',
      sessionToggleShort: 'RU⇄EN',
      sessionToggleAria: 'Включить или выключить переводчик для этой сессии',
      sessionToggleOn: 'Переводчик RU⇄EN включён для этой сессии',
      sessionToggleOff: 'Переводчик RU⇄EN выключен для этой сессии. Нажмите, чтобы включить.',
      sessionToggleLoading: 'Проверяю состояние переводчика для сессии…',
      sessionToggleSaving: 'Обновляю состояние переводчика для сессии…',
      sessionToggleError: 'Не удалось переключить переводчик для сессии.',
      sessionTipOn: 'RU⇄EN · включён. Нажмите, чтобы выключить.',
      sessionTipOff: 'RU⇄EN · выключен. Нажмите, чтобы включить.',
      sessionTipLoading: 'RU⇄EN · проверяю…',
      sessionTipSaving: 'RU⇄EN · сохраняю…',
      sessionTipError: 'RU⇄EN · ошибка. Нажмите, чтобы повторить.',
      originalPromptLabel: 'Оригинал запроса (RU)',
      answerTranslationLabel: 'Перевод на русский',
      answerTranslationPending: 'Перевожу ответ на русский…',
      answerTranslationButton: 'Перевести на русский',
      answerTranslationFailed: 'Не удалось перевести ответ.',
    }

    const S = {
      page: {
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        boxSizing: 'border-box',
      },
      shell: {
        flex: '1',
        minHeight: 0,
        width: '100%',
        maxWidth: 900,
        margin: '0 auto',
        padding: '0 clamp(14px, 3vw, 28px)',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
      },
      top: {
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        paddingTop: 'calc(22px + var(--dsh-frame-top-clearance, 0px))',
        paddingBottom: 10,
      },
      headerRow: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
      },
      titleWrap: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        minWidth: 0,
        flex: '1 1 300px',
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
      switchButton: {
        flex: 'none',
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 999,
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 12px 5px 7px',
        fontSize: 12,
        lineHeight: '18px',
        cursor: 'pointer',
        fontFamily: 'inherit',
      },
      switchTrack: {
        width: 28,
        height: 16,
        borderRadius: 999,
        position: 'relative',
        flex: 'none',
        transition: 'background-color 120ms ease',
      },
      switchKnob: {
        width: 12,
        height: 12,
        borderRadius: '50%',
        position: 'absolute',
        top: 2,
        left: 2,
        background: 'var(--dsw-alias-bg-base)',
        transition: 'transform 120ms ease',
      },
      settings: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 12,
        background: 'var(--dsw-alias-bg-layer-1)',
        overflow: 'hidden',
      },
      summary: {
        padding: '10px 14px',
        cursor: 'pointer',
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
      },
      settingsBody: {
        padding: '0 14px 14px',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
        gap: 12,
      },
      field: {
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        minWidth: 0,
      },
      fieldLabel: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      select: {
        width: '100%',
        boxSizing: 'border-box',
        appearance: 'auto',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        padding: '7px 9px',
        fontSize: 13,
        lineHeight: '18px',
        fontFamily: 'inherit',
      },
      note: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      alert: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 12px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1)',
        fontSize: 13,
        lineHeight: '20px',
      },
      alertText: {
        flex: '1',
        minWidth: 0,
      },
      historyBar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingTop: 2,
      },
      historyBarTitle: {
        fontSize: 12,
        lineHeight: '18px',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--dsw-alias-label-secondary)',
      },
      linkButton: {
        appearance: 'none',
        border: 0,
        borderRadius: 6,
        background: 'transparent',
        color: 'var(--dsw-alias-brand-primary)',
        padding: '4px 6px',
        fontSize: 12,
        lineHeight: '18px',
        cursor: 'pointer',
        fontFamily: 'inherit',
      },
      linkButtonMuted: {
        appearance: 'none',
        border: 0,
        borderRadius: 6,
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        padding: '4px 6px',
        fontSize: 12,
        lineHeight: '18px',
        cursor: 'pointer',
        fontFamily: 'inherit',
      },
      history: {
        flex: '1',
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '6px 2px 20px',
      },
      empty: {
        border: '1px dashed var(--dsw-alias-border-l2)',
        borderRadius: 12,
        padding: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      },
      emptyTitle: {
        margin: 0,
        fontSize: 14,
        lineHeight: '20px',
        fontWeight: 600,
      },
      emptyBody: {
        margin: 0,
        fontSize: 13,
        lineHeight: '21px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      emptyNote: {
        margin: 0,
        fontSize: 12,
        lineHeight: '19px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      turn: {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      },
      userRow: {
        alignSelf: 'flex-end',
        maxWidth: '88%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 5,
      },
      roleLabel: {
        fontSize: 11,
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      userBubble: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: '14px 14px 4px 14px',
        background: 'var(--dsw-alias-bg-layer-2)',
        padding: '10px 13px',
        fontSize: 14,
        lineHeight: '22px',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        maxWidth: '100%',
        boxSizing: 'border-box',
      },
      promptDetails: {
        maxWidth: '100%',
        fontSize: 12,
        color: 'var(--dsw-alias-label-secondary)',
      },
      promptSummary: {
        cursor: 'pointer',
        lineHeight: '18px',
        textAlign: 'right',
      },
      codeBox: {
        margin: '6px 0 0',
        padding: '10px 12px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        fontSize: 13,
        lineHeight: '21px',
        fontFamily: 'inherit',
        textAlign: 'left',
        boxSizing: 'border-box',
      },
      answerCard: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 14,
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        minWidth: 0,
      },
      answerHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
      },
      badges: {
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 6,
      },
      badge: {
        display: 'inline-flex',
        alignItems: 'center',
        border: '1px solid currentColor',
        borderRadius: 999,
        padding: '3px 8px',
        fontSize: 11,
        lineHeight: '16px',
        fontWeight: 600,
        letterSpacing: '0.01em',
      },
      answerActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        flexWrap: 'wrap',
      },
      answerText: {
        margin: 0,
        fontSize: 14,
        lineHeight: '23px',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      },
      original: {
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        paddingTop: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      },
      originalLabel: {
        fontSize: 11,
        lineHeight: '16px',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--dsw-alias-label-secondary)',
      },
      pendingCard: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 14,
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '14px 16px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 11,
      },
      spinner: {
        flex: 'none',
        width: 16,
        height: 16,
        marginTop: 2,
        borderRadius: '50%',
        border: '2px solid var(--dsw-alias-border-l2)',
        borderTopColor: 'var(--dsw-alias-brand-primary)',
        boxSizing: 'border-box',
      },
      composer: {
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '12px 0 calc(12px + env(safe-area-inset-bottom, 0px))',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-base)',
      },
      composerCard: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 14,
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      },
      textarea: {
        width: '100%',
        minHeight: 66,
        maxHeight: 210,
        boxSizing: 'border-box',
        resize: 'vertical',
        border: 0,
        padding: 0,
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit',
        fontSize: 14,
        lineHeight: '22px',
      },
      composerRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
      },
      composerRight: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginLeft: 'auto',
      },
      count: {
        fontSize: 11,
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
        fontVariantNumeric: 'tabular-nums',
      },
      primaryButton: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-brand-primary)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-brand-primary)',
        padding: '6px 14px',
        fontSize: 13,
        lineHeight: '18px',
        fontWeight: 600,
        cursor: 'pointer',
        fontFamily: 'inherit',
      },
      stopButton: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        padding: '6px 14px',
        fontSize: 13,
        lineHeight: '18px',
        cursor: 'pointer',
        fontFamily: 'inherit',
      },
      disabledButton: {
        opacity: 0.5,
        cursor: 'default',
      },
      storageNote: {
        margin: 0,
        textAlign: 'center',
        fontSize: 11,
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      answerTranslation: {
        margin: '0 0 8px',
        padding: '8px 10px',
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: 13,
        lineHeight: '21px',
        maxWidth: '100%',
        boxSizing: 'border-box',
      },
      answerTranslationHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 2,
      },
      answerTranslationLabel: {
        fontSize: 11,
        lineHeight: '16px',
        fontWeight: 600,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-secondary)',
      },
      answerTranslationText: {
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      },
      answerTranslationNote: {
        margin: 0,
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      answerTranslationWarn: {
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-state-error-primary)',
      },
      userOriginal: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        maxWidth: '88%',
        boxSizing: 'border-box',
        padding: '6px 10px',
        border: '1px dashed var(--dsw-alias-border-l2)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1)',
        fontSize: 12,
        lineHeight: '18px',
        overflowWrap: 'anywhere',
      },
      userOriginalLabel: {
        fontSize: 11,
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      userOriginalText: {
        whiteSpace: 'pre-wrap',
        color: 'var(--dsw-alias-label-primary)',
      },
    }

    const CSS = `
      .ru-en-bridge-page button:focus-visible,
      .ru-en-bridge-page summary:focus-visible,
      .ru-en-bridge-page select:focus-visible,
      .ru-en-bridge-page textarea:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px;
      }
      .ru-en-bridge-page textarea::placeholder {
        color: var(--dsw-alias-label-secondary);
        opacity: 0.85;
      }
      .ru-en-bridge-spinner {
        animation: ru-en-bridge-spin 0.85s linear infinite;
      }
      @keyframes ru-en-bridge-spin {
        to { transform: rotate(360deg); }
      }
      @media (prefers-reduced-motion: reduce) {
        .ru-en-bridge-spinner { animation: none; }
      }
      @media (max-height: 620px) {
        .ru-en-bridge-page { overflow-y: auto !important; }
        .ru-en-bridge-shell {
          flex: 0 0 auto !important;
          min-height: 560px;
        }
        .ru-en-bridge-history { min-height: 160px; }
      }
    `

    // Same compact icon button and tooltip language as dsh-voice-dialog:
    // a 28px hit target, an 18px thin outline glyph and host theme tokens.
    // The styles stay local because client plugins are standalone.
    const ICON_CSS = `
      .dsh-ru-en-icon-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }
      .dsh-ru-en-icon {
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
      .dsh-ru-en-icon svg {
        display: block;
        flex: none;
        width: 18px;
        height: 18px;
      }
      @media (hover: hover) {
        .dsh-ru-en-icon:hover:not(:disabled) {
          background: var(--dsw-alias-interactive-bg-hover);
        }
      }
      .dsh-ru-en-icon:active:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-active);
      }
      .dsh-ru-en-icon:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 2px;
      }
      .dsh-ru-en-icon[data-active='true'] {
        color: var(--dsw-alias-state-business-primary);
      }
      .dsh-ru-en-icon[data-error='true'] {
        color: var(--dsw-alias-state-error-primary);
      }
      .dsh-ru-en-icon[data-busy='true'] {
        opacity: 0.6;
        cursor: default;
      }
      .dsh-ru-en-icon::after {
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
      .dsh-ru-en-icon[data-active='true']::after {
        display: block;
      }
      .dsh-ru-en-icon[data-busy='true']::after {
        display: block;
        border: 1.5px solid currentColor;
        background: transparent;
      }
      .dsh-ru-en-tooltip {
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
      .dsh-ru-en-icon-wrap:hover .dsh-ru-en-tooltip,
      .dsh-ru-en-icon:focus-visible + .dsh-ru-en-tooltip {
        opacity: 1;
        visibility: visible;
        transform: translateY(0);
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-ru-en-icon,
        .dsh-ru-en-tooltip {
          transition: none;
        }
      }
    `

    const LANGUAGE_CODES = ['en', 'ru', 'mixed', 'other', 'none']

    /**
     * @param {unknown} value - a saved route candidate.
     * @returns {{provider: string, model: string} | null} normalized route.
     */
    function routeOrNull(value) {
      if (value === null || typeof value !== 'object') return null
      if (typeof value.provider !== 'string' || value.provider.trim() === '') return null
      if (typeof value.model !== 'string' || value.model.trim() === '') return null
      return { provider: value.provider.trim(), model: value.model.trim() }
    }

    /** @param {unknown} value - a saved turn candidate. @returns {boolean} whether it is displayable. */
    function isSavedTurn(value) {
      if (value === null || typeof value !== 'object') return false
      if (typeof value.id !== 'string' || typeof value.ruInput !== 'string' || typeof value.enPrompt !== 'string') return false
      if (typeof value.raw !== 'string' || typeof value.translated !== 'string') return false
      return LANGUAGE_CODES.includes(value.rawLanguage)
    }

    /** @returns {{settings: any, turns: any[]} | null} locally persisted page state. */
    function readSavedState() {
      try {
        if (typeof localStorage === 'undefined') return null
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object' || parsed.version !== 1) return null
        const sourceSettings = parsed.settings !== null && typeof parsed.settings === 'object' ? parsed.settings : {}
        const savedTurns = Array.isArray(parsed.turns) ? parsed.turns.filter(isSavedTurn).slice(-MAX_TURNS) : []
        const turns = savedTurns.map((turn) => {
          const wasPending = turn.translationPending === true
          return {
            ...turn,
            translationLanguage: LANGUAGE_CODES.includes(turn.translationLanguage) ? turn.translationLanguage : null,
            translationError: wasPending ? 'interrupted' : (typeof turn.translationError === 'string' ? turn.translationError : null),
            translationPending: false,
          }
        })
        return {
          settings: {
            enabled: sourceSettings.enabled !== false,
            translator: routeOrNull(sourceSettings.translator),
            main: routeOrNull(sourceSettings.main),
          },
          turns,
        }
      } catch {
        return null
      }
    }

    /** @param {any} settings - page settings. @param {any[]} turns - displayed turns. @returns {void} */
    function writeSavedState(settings, turns) {
      try {
        if (typeof localStorage === 'undefined') return
        let stored = turns.slice(-MAX_TURNS)
        for (;;) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, settings, turns: stored }))
            return
          } catch {
            if (stored.length === 0) return
            stored = stored.slice(1)
          }
        }
      } catch {
        // Local storage is an optional convenience; the page still works without it.
      }
    }

    /** @param {any} catalog - catalog answer. @param {any} route - route candidate. @returns {boolean} whether the catalog lists it. */
    function routeInCatalog(catalog, route) {
      if (catalog === null || typeof catalog !== 'object' || route === null || typeof route !== 'object') return false
      if (!Array.isArray(catalog.providers)) return false
      const provider = catalog.providers.find((item) => item !== null && item.id === route.provider)
      return provider !== undefined && Array.isArray(provider.models) && provider.models.some((item) => item.id === route.model)
    }

    /**
     * Keep a valid saved selection, otherwise use the catalog's current default.
     *
     * @param {any} saved - saved route candidate.
     * @param {any} fallback - catalog default route.
     * @param {any} catalog - catalog answer.
     * @returns {{provider: string, model: string} | null} effective route.
     */
    function pickRoute(saved, fallback, catalog) {
      if (routeInCatalog(catalog, saved)) return routeOrNull(saved)
      if (routeInCatalog(catalog, fallback)) return routeOrNull(fallback)
      return null
    }

    /** @param {any} route - provider/model pair. @returns {string} select value. */
    function routeValue(route) {
      return route === null || route === undefined ? '' : JSON.stringify([route.provider, route.model])
    }

    /** @param {string} value - select value. @returns {{provider: string, model: string} | null} route. */
    function parseRouteValue(value) {
      try {
        const parsed = JSON.parse(value)
        if (!Array.isArray(parsed) || parsed.length !== 2) return null
        return routeOrNull({ provider: parsed[0], model: parsed[1] })
      } catch {
        return null
      }
    }

    /** @param {string} code - language code. @param {Function} t - translate function. @returns {string} short label. */
    function languageLabel(code, t) {
      return t(`lang_${LANGUAGE_CODES.includes(code) ? code : 'other'}`)
    }

    /** @param {unknown} text - text to inspect. @returns {boolean} whether it contains any non-Latin letter. */
    function containsNonLatinLetters(text) {
      for (const character of String(text ?? '')) {
        if (/\p{L}/u.test(character) && !/\p{Script=Latin}/u.test(character)) return true
      }
      return false
    }

    /**
     * Build the English-only main-model history from displayed turns. Only a
     * turn whose raw answer was detected as English prose is included. A turn
     * with a Russian, mixed, other, or letterless answer stays out of the
     * English context, matching both the warning text and the Host guard.
     *
     * @param {any[]} turns - displayed turns, oldest first.
     * @returns {Array<{role: 'user' | 'assistant', content: string}>} English messages.
     */
    function buildEnglishHistory(turns) {
      const valid = []
      for (const turn of turns) {
        if (turn === null || typeof turn !== 'object') continue
        if (turn.rawLanguage !== 'en') continue
        if (typeof turn.enPrompt !== 'string' || typeof turn.raw !== 'string') continue
        if (containsNonLatinLetters(turn.enPrompt) || containsNonLatinLetters(turn.raw)) continue
        valid.push(turn)
      }
      const selected = []
      let chars = 0
      for (let index = valid.length - 1; index >= 0; index -= 1) {
        const turn = valid[index]
        if (selected.length >= 8) break
        const size = turn.enPrompt.length + turn.raw.length
        if (chars + size > 100_000) break
        selected.unshift(turn)
        chars += size
      }
      const messages = []
      for (const turn of selected) {
        messages.push({ role: 'user', content: turn.enPrompt })
        messages.push({ role: 'assistant', content: turn.raw })
      }
      return messages
    }

    /** @param {unknown} error - fetch/API failure. @param {Function} t - translate function. @returns {string} message. */
    function errorText(error, t) {
      if (error !== null && typeof error === 'object') {
        if (error.code === 'NETWORK') return t('networkError')
        if (typeof error.message === 'string' && error.message.trim() !== '') return error.message
      }
      return t('unknownError')
    }

    /** @param {any} error - failure. @returns {boolean} whether it is caller cancellation. */
    function isAbort(error) {
      return error !== null && typeof error === 'object' && (error.name === 'AbortError' || error.code === 'ABORT_ERR')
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
          headers: options.body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: options.signal,
        })
      } catch (error) {
        if (isAbort(error)) throw error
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
        const error = new Error(payload !== null && typeof payload.message === 'string' ? payload.message : `HTTP ${response.status}`)
        if (payload !== null && typeof payload.code === 'string') error.code = payload.code
        throw error
      }
      return payload
    }

    /** The left-sidebar glyph: two opposing speech bubbles with a swap arrow. */
    function BridgeMark(props) {
      const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 20
      const strokeWidth = props?.active === true ? 1.9 : 1.6
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        },
        h('path', {
          d: 'M4 6.2h10.2a2.8 2.8 0 0 1 2.8 2.8v2.7a2.8 2.8 0 0 1-2.8 2.8H8.3L5 16.8v-2.3H4A2.8 2.8 0 0 1 1.2 11.7V9A2.8 2.8 0 0 1 4 6.2Z',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M10.8 15.2h8.9a2.9 2.9 0 0 1 2.9 2.9v.1a2.9 2.9 0 0 1-2.9 2.9h-1.1v1.8l-3.1-1.8h-4.7a2.9 2.9 0 0 1-2.9-2.9',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinejoin: 'round',
          strokeLinecap: 'round',
        }),
      )
    }

    /**
     * ------------------------------------------------------------------
     * Per-session bridge for ordinary DSH chat sessions.
     *
     * The Host stores the switch per session (default off); the composer
     * toggle reads and changes it. While it is on:
     *  - a user message whose text needed translation carries its Russian
     *    original in `source.ruEnBridge.original`; the user.before chain
     *    renders that original above the English bubble;
     *  - the final answer of a Turn is translated back to Russian inside the
     *    turn-tail slot, lazily and only for the latest Turn automatically.
     * ------------------------------------------------------------------
     */

    const EMPTY_CHAT_SNAPSHOT = {
      order: [],
      nodes: { get: () => undefined },
      locations: { getTurn: () => [] },
      timeline: { turnOrder: [], turns: new Map() },
    }

    /** @type {Map<string, any>} */
    const sessionBridgeStates = new Map()
    const sessionBridgeListeners = new Set()
    const answerTranslationCache = new Map()
    const answerTranslationPending = new Map()

    /** @param {string} sessionId - session identity. @returns {any} cached or default switch state. */
    function sessionBridgeState(sessionId) {
      return sessionBridgeStates.get(sessionId) ?? { status: 'idle', enabled: false, translator: null, error: '' }
    }

    function notifySessionBridge() {
      for (const listener of [...sessionBridgeListeners]) {
        try {
          listener()
        } catch {
          // A listener must not break the shared store.
        }
      }
    }

    /** @param {() => void} listener - redraw callback. @returns {() => void} unsubscribe. */
    function subscribeSessionBridge(listener) {
      sessionBridgeListeners.add(listener)
      return () => { sessionBridgeListeners.delete(listener) }
    }

    function storeSessionBridge(sessionId, patch) {
      sessionBridgeStates.set(sessionId, { ...sessionBridgeState(sessionId), ...patch })
      notifySessionBridge()
    }

    /**
     * Read one session's switch from the Host. Also called lazily when the
     * toggle or a translation row first mounts.
     *
     * @param {string} sessionId - session identity.
     * @param {boolean} [force] - re-read even when a state is already known.
     */
    function loadSessionBridge(sessionId, force = false) {
      if (typeof sessionId !== 'string' || sessionId === '') return
      const current = sessionBridgeStates.get(sessionId)
      if (!force && current !== undefined
        && (current.status === 'loading' || current.status === 'ready' || current.status === 'saving')) return
      storeSessionBridge(sessionId, { status: 'loading', error: '' })
      apiRequest('/session-state', { method: 'POST', body: { sessionId } }).then((data) => {
        storeSessionBridge(sessionId, {
          status: 'ready',
          enabled: data.enabled === true,
          translator: routeOrNull(data.translator),
          error: '',
        })
      }).catch((failure) => {
        storeSessionBridge(sessionId, { status: 'error', error: errorText(failure, (key) => en[key] || key) })
      })
    }

    /**
     * Ask the Host to turn the bridge on or off for one session.
     *
     * @param {string} sessionId - session identity.
     * @param {boolean} enabled - desired state.
     */
    function switchSessionBridge(sessionId, enabled) {
      const previous = sessionBridgeState(sessionId)
      if (previous.status === 'loading' || previous.status === 'saving') return
      const saved = readSavedState()
      const translator = routeOrNull(saved === null ? null : saved.settings.translator)
      storeSessionBridge(sessionId, { status: 'saving', enabled, error: '' })
      apiRequest('/session-enable', {
        method: 'POST',
        body: { sessionId, enabled, ...(translator === null ? {} : { translator }) },
      }).then((data) => {
        storeSessionBridge(sessionId, {
          status: 'ready',
          enabled: data.enabled === true,
          translator: routeOrNull(data.translator),
          error: '',
        })
      }).catch((failure) => {
        storeSessionBridge(sessionId, {
          ...previous,
          status: previous.status === 'ready' ? 'ready' : 'error',
          error: errorText(failure, (key) => en[key] || key),
        })
      })
    }

    /**
     * Subscribe one component to the shared per-session switch store.
     *
     * @param {string} sessionId - session identity.
     * @returns {any} switch state.
     */
    function useSessionBridge(sessionId) {
      const [, redraw] = React.useState(0)
      React.useEffect(() => subscribeSessionBridge(() => redraw((value) => value + 1)), [sessionId])
      React.useEffect(() => { loadSessionBridge(sessionId) }, [sessionId])
      return sessionBridgeState(sessionId)
    }

    /** @param {string} sessionId - session identity. @param {string} messageId - answer identity. @returns {string} cache key. */
    function answerTranslationKey(sessionId, messageId) {
      return `${sessionId}\u0000${messageId}`
    }

    /**
     * Translate one answer once per browser session; the Host keeps the
     * durable cache, so a reload only refetches the already-translated text.
     *
     * @param {string} sessionId - session identity.
     * @param {string} messageId - durable assistant message identity.
     * @param {string} text - raw English answer text.
     * @returns {Promise<{text: string, language: string, cached: boolean}>} translation.
     */
    function translateAnswerForSession(sessionId, messageId, text) {
      const key = answerTranslationKey(sessionId, messageId)
      const cached = answerTranslationCache.get(key)
      if (cached !== undefined) return Promise.resolve(cached)
      const pending = answerTranslationPending.get(key)
      if (pending !== undefined) return pending
      const request = apiRequest('/session-answer', {
        method: 'POST',
        body: { sessionId, messageId, text },
      }).then((data) => {
        const result = { text: data.text, language: data.language, cached: data.cached === true }
        answerTranslationCache.set(key, result)
        return result
      }).finally(() => { answerTranslationPending.delete(key) })
      answerTranslationPending.set(key, request)
      return request
    }

    /** Two opposing exchange arrows, drawn like the voice-dialog glyph. */
    function BridgeGlyph() {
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
        d: 'M2.6 5.1h10.5M10.35 2.45 12.9 5.1l-2.55 2.65',
      }),
      h('path', {
        vectorEffect: 'non-scaling-stroke',
        d: 'M13.4 10.9H2.9M5.65 8.25 3.1 10.9l2.55 2.65',
      }))
    }

    /**
     * The compact RU⇄EN toggle in the composer tool row. It is off by default
     * for a new Session and persists per Session.
     */
    function SessionBridgeToggle(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
      const sessionId = props.sessionId
      const state = useSessionBridge(typeof sessionId === 'string' ? sessionId : '')
      if (typeof sessionId !== 'string' || sessionId === '') return null
      const enabled = state.enabled === true
      const busy = state.status === 'loading' || state.status === 'saving'
      const failed = state.status === 'error'
      const tooltip = failed
        ? state.error !== '' ? `${t('sessionTipError')} ${state.error}` : t('sessionTipError')
        : state.status === 'loading'
          ? t('sessionTipLoading')
          : state.status === 'saving'
            ? t('sessionTipSaving')
            : enabled ? t('sessionTipOn') : t('sessionTipOff')
      const tipId = `dsh-ru-en-tip-${sessionId.replace(/[^A-Za-z0-9_-]/g, '')}`
      return h(React.Fragment, null,
        h('style', null, ICON_CSS),
        h('span', { className: 'dsh-ru-en-icon-wrap' },
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': enabled,
            'aria-label': t('sessionToggleAria'),
            'aria-describedby': tipId,
            'aria-busy': busy ? true : undefined,
            disabled: busy,
            onMouseDown: (event) => event.preventDefault(),
            onClick: () => { switchSessionBridge(sessionId, !enabled) },
            'data-ru-en-bridge-toggle': sessionId,
            'data-active': enabled ? 'true' : 'false',
            'data-busy': busy ? 'true' : 'false',
            'data-error': failed ? 'true' : 'false',
            className: 'dsh-ru-en-icon',
          },
          h(BridgeGlyph)),
          h('span', { id: tipId, role: 'tooltip', className: 'dsh-ru-en-tooltip' }, tooltip)))
    }

    /**
     * Small decoration above a durable user bubble: the Russian prompt the
     * user actually typed, before the Host replaced its text with English.
     */
    function UserOriginalBlock(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
      const original = props.matched?.original
      if (typeof original !== 'string' || original.trim() === '') return null
      return h('div', { style: S.userOriginal, 'data-ru-en-bridge-original': 'true' },
        h('span', { style: S.userOriginalLabel }, t('originalPromptLabel')),
        h('span', { style: S.userOriginalText }, original))
    }

    /** @param {unknown} blocks - assistant blocks in Chat view shape. @returns {string} translatable reply text. */
    function assistantReplyText(blocks) {
      if (!Array.isArray(blocks)) return ''
      const texts = []
      for (const block of blocks) {
        if (block === null || typeof block !== 'object') continue
        if (block.kind === 'tool-call') return ''
        if (block.kind === 'text' && typeof block.text === 'string' && block.text.trim() !== '') texts.push(block.text)
      }
      return texts.join('\n\n').trim()
    }

    /**
     * Find the Turn's closing reply through the Host-computed turn-tail node.
     * Returns null for a Turn without a text reply (tool-only, running, failed).
     *
     * @param {any} snapshot - Chat snapshot.
     * @param {number} turn - Turn number.
     * @returns {{messageId: string, text: string} | null} closing reply, when present.
     */
    function closingReplyFromSnapshot(snapshot, turn) {
      if (snapshot === null || snapshot === undefined || !Array.isArray(snapshot.order)) return null
      for (let index = snapshot.order.length - 1; index >= 0; index -= 1) {
        const node = snapshot.nodes?.get?.(snapshot.order[index])
        if (node === undefined || node === null || node.kind !== 'turn-tail' || node.data?.turn !== turn) continue
        const closing = node.data?.closing
        if (closing === null || closing === undefined) return null
        const messageId = closing.finalNode?.messageId
        const text = assistantReplyText(closing.blocks ?? closing.finalNode?.blocks)
        if (typeof messageId !== 'string' || messageId === '' || text === '') return null
        return { messageId, text }
      }
      return null
    }

    /**
     * Russian translation of a completed Turn's final answer. Rendered in the
     * `conversation.chat.turnTail` slot, just before the Turn's action row.
     * The latest Turn translates automatically; older Turns offer a button so
     * opening a long history with the switch on does not bill many calls.
     */
    function AnswerTranslationTail(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
      const sessionId = props.sessionId
      // The turn-tail owner passes a TurnLocation object; accept a plain
      // number as well so the component can be rendered in isolation.
      const turn = typeof props.turn === 'number'
        ? props.turn
        : (props.turn !== null && typeof props.turn === 'object' && typeof props.turn.turn === 'number'
          ? props.turn.turn
          : undefined)
      const useChat = typeof props.useChat === 'function'
        ? props.useChat
        : (selector) => selector(EMPTY_CHAT_SNAPSHOT)
      const messageId = useChat((snapshot) => closingReplyFromSnapshot(snapshot, turn)?.messageId ?? '')
      const text = useChat((snapshot) => closingReplyFromSnapshot(snapshot, turn)?.text ?? '')
      const latestTurn = useChat((snapshot) => (
        Array.isArray(snapshot?.timeline?.turnOrder) && snapshot.timeline.turnOrder.at(-1) === turn
      ))
      const bridge = useSessionBridge(typeof sessionId === 'string' ? sessionId : '')
      const [requested, setRequested] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [failure, setFailure] = React.useState('')
      const [pending, setPending] = React.useState(false)
      const [retryTick, setRetryTick] = React.useState(0)
      const stateKey = `${sessionId ?? ''}\u0000${messageId}\u0000${turn ?? ''}`
      const renderedKey = React.useRef(stateKey)
      const enabled = bridge.enabled === true
      const auto = enabled && latestTurn === true
      const shouldTranslate = enabled && messageId !== '' && text !== '' && (auto || requested)

      // A reused slot component must not show the previous Session's/Turn's
      // translated answer while switching to a different one.
      React.useEffect(() => {
        if (renderedKey.current === stateKey) return
        renderedKey.current = stateKey
        setResult(null)
        setFailure('')
        setRequested(false)
        setPending(false)
        setRetryTick(0)
      }, [stateKey])

      React.useEffect(() => {
        if (!shouldTranslate) return
        const cached = answerTranslationCache.get(answerTranslationKey(sessionId, messageId))
        if (cached !== undefined) {
          setResult((current) => (current === cached ? current : cached))
          setPending(false)
          return
        }
        if (result !== null || failure !== '') return
        setPending(true)
        translateAnswerForSession(sessionId, messageId, text).then((payload) => {
          setResult(payload)
          setPending(false)
        }).catch((error) => {
          setFailure(errorText(error, t))
          setPending(false)
        })
      }, [shouldTranslate, sessionId, messageId, text, result, failure, retryTick])

      if (!enabled || messageId === '' || text === '') return null
      if (result !== null) {
        return h('div', { style: S.answerTranslation, 'data-ru-en-bridge-answer': messageId },
          h('div', { style: S.answerTranslationHead },
            h('span', { style: S.answerTranslationLabel }, t('answerTranslationLabel'))),
          h('div', { style: S.answerTranslationText }, result.text),
          result.language !== undefined && result.language !== 'ru'
            ? h('div', { style: S.answerTranslationWarn }, t('unexpectedTranslation'))
            : null)
      }
      if (failure !== '') {
        return h('div', {
          style: { ...S.answerTranslation, borderColor: 'var(--dsw-alias-state-error-primary)' },
          role: 'alert',
        },
        h('p', { style: S.answerTranslationNote }, `${t('answerTranslationFailed')} ${failure}`),
        h('button', {
          type: 'button',
          style: S.linkButton,
          onClick: () => { setFailure(''); setRetryTick((value) => value + 1) },
        }, t('retry')))
      }
      if (pending) {
        return h('div', { style: S.answerTranslation, 'aria-live': 'polite' },
          h('p', { style: S.answerTranslationNote }, t('answerTranslationPending')))
      }
      if (!auto && !requested) {
        return h('div', { style: S.answerTranslation },
          h('button', {
            type: 'button',
            style: S.linkButton,
            onClick: () => setRequested(true),
          }, t('answerTranslationButton')))
      }
      return null
    }

    /**
     * Build the page component for one Client context.
     *
     * @param {any} ctx - Client Cordis context.
     * @returns {Function} main-panel component.
     */
    function createPanel(ctx) {
      return function RussianEnglishBridgePanel(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => en[key] || key
        const saved = React.useRef(undefined)
        if (saved.current === undefined) saved.current = readSavedState()
        const [settings, setSettings] = React.useState(() => saved.current?.settings ?? { enabled: true, translator: null, main: null })
        const [turns, setTurns] = React.useState(() => saved.current?.turns ?? [])
        const [catalog, setCatalog] = React.useState(null)
        const [catalogLoading, setCatalogLoading] = React.useState(true)
        const [catalogError, setCatalogError] = React.useState('')
        const [reloadTick, setReloadTick] = React.useState(0)
        const [draft, setDraft] = React.useState('')
        const [phase, setPhase] = React.useState('idle')
        const [error, setError] = React.useState('')
        const [showOriginal, setShowOriginal] = React.useState({})
        const [copyState, setCopyState] = React.useState({ id: null, ok: false })
        const [modelNotice, setModelNotice] = React.useState('')
        const runningRef = React.useRef(null)
        const scrollRef = React.useRef(null)
        const copyTimerRef = React.useRef(null)
        const settingsRef = React.useRef(settings)
        settingsRef.current = settings
        const busy = phase !== 'idle'

        React.useEffect(() => {
          writeSavedState(settings, turns)
        }, [settings, turns])

        React.useEffect(() => {
          let alive = true
          const controller = new AbortController()
          setCatalogLoading(true)
          setCatalogError('')
          apiRequest('/catalog', { method: 'GET', signal: controller.signal }).then((data) => {
            if (!alive) return
            const previous = settingsRef.current
            const translator = pickRoute(previous.translator, data.defaultRoute, data)
            const main = pickRoute(previous.main, data.defaultRoute, data)
            const hasFallback = translator !== null || main !== null
            const replaced = hasFallback && (
              (previous.translator !== null && !routeInCatalog(data, previous.translator))
              || (previous.main !== null && !routeInCatalog(data, previous.main))
            )
            setCatalog(data)
            setSettings((current) => ({ ...current, translator, main }))
            setModelNotice(replaced ? t('modelReplaced') : '')
          }).catch((failure) => {
            if (!alive || isAbort(failure)) return
            setCatalogError(errorText(failure, t))
          }).finally(() => {
            if (alive) setCatalogLoading(false)
          })
          return () => {
            alive = false
            controller.abort()
          }
        }, [reloadTick])

        React.useEffect(() => {
          const element = scrollRef.current
          if (element !== null && element !== undefined) element.scrollTop = element.scrollHeight
        }, [turns.length, phase])

        React.useEffect(() => () => {
          const controller = runningRef.current
          if (controller !== null && controller !== undefined) controller.abort()
          if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
        }, [])

        const stopRunning = () => {
          const controller = runningRef.current
          runningRef.current = null
          if (controller !== null && controller !== undefined) controller.abort()
          setTurns((current) => current.map((turn) => turn.translationPending === true
            ? { ...turn, translationPending: false, translationError: 'interrupted', translationLanguage: null }
            : turn))
          setPhase('idle')
        }

        const toggleEnabled = () => {
          const next = !settings.enabled
          if (!next) stopRunning()
          setSettings((current) => ({ ...current, enabled: next }))
          if (!next) setError('')
        }

        const clearDialog = () => {
          if (turns.length > 0 && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(t('clearConfirm'))) return
          stopRunning()
          setTurns([])
          setDraft('')
          setError('')
          setShowOriginal({})
          setCopyState({ id: null, ok: false })
        }

        const copyAnswer = async (turn) => {
          try {
            if (typeof navigator === 'undefined' || navigator.clipboard === undefined || typeof navigator.clipboard.writeText !== 'function') {
              throw new Error('clipboard unavailable')
            }
            await navigator.clipboard.writeText(turn.translated)
            if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
            setCopyState({ id: turn.id, ok: true })
            copyTimerRef.current = setTimeout(() => {
              copyTimerRef.current = null
              setCopyState({ id: null, ok: false })
            }, 2000)
          } catch {
            setCopyState({ id: turn.id, ok: false })
          }
        }

        const run = async () => {
          const initialDraft = draft
          const text = initialDraft.trim()
          if (busy || !settings.enabled) return
          if (text === '') return
          if (settings.translator === null || settings.main === null) {
            setError(t('noRoute'))
            return
          }
          const controller = new AbortController()
          runningRef.current = controller
          if (copyTimerRef.current !== null) {
            clearTimeout(copyTimerRef.current)
            copyTimerRef.current = null
          }
          setError('')
          setCopyState({ id: null, ok: false })
          try {
            setPhase('input')
            const prompt = await apiRequest('/translate', {
              body: { enabled: true, source: 'ru', text, route: settings.translator },
              signal: controller.signal,
            })
            if (controller.signal.aborted) return
            if ((prompt.language !== 'en' && prompt.language !== 'none') || containsNonLatinLetters(prompt.text)) {
              throw new Error(t('promptTranslationFailed'))
            }

            setPhase('answer')
            const messages = buildEnglishHistory(turns)
            messages.push({ role: 'user', content: prompt.text })
            const answer = await apiRequest('/chat', {
              body: { enabled: true, route: settings.main, messages },
              signal: controller.signal,
            })
            if (controller.signal.aborted) return

            const needsTranslation = answer.language === 'en' || answer.language === 'mixed' || answer.language === 'other'
            const turn = {
              id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
              ruInput: text,
              enPrompt: prompt.text,
              enPromptLanguage: prompt.language,
              raw: answer.text,
              rawLanguage: answer.language,
              translated: answer.text,
              translationLanguage: needsTranslation ? null : answer.language,
              translationError: null,
              translationPending: needsTranslation,
              truncated: answer.truncated === true,
              createdAt: Date.now(),
            }
            setTurns((current) => [...current, turn].slice(-MAX_TURNS))
            // Keep text the user started typing for the next turn while this
            // one was running; clear only the prompt that was just consumed.
            setDraft((current) => (current === initialDraft ? '' : current))
            if (!needsTranslation) return

            // The raw answer is already durable in the page state. Stopping or
            // switching the translator off from here on therefore keeps it and
            // marks only its translation as interrupted.
            setPhase('output')
            try {
              const translatedAnswer = await apiRequest('/translate', {
                body: { enabled: true, source: 'en', text: answer.text, route: settings.translator },
                signal: controller.signal,
              })
              if (controller.signal.aborted) return
              setTurns((current) => current.map((item) => item.id === turn.id
                ? {
                    ...item,
                    translated: translatedAnswer.text,
                    translationLanguage: translatedAnswer.language,
                    translationError: null,
                    translationPending: false,
                  }
                : item))
            } catch (failure) {
              if (controller.signal.aborted || isAbort(failure)) return
              setTurns((current) => current.map((item) => item.id === turn.id
                ? { ...item, translationLanguage: null, translationError: errorText(failure, t), translationPending: false }
                : item))
            }
          } catch (failure) {
            if (controller.signal.aborted || isAbort(failure)) return
            setError(errorText(failure, t))
          } finally {
            if (runningRef.current === controller) {
              runningRef.current = null
              setPhase('idle')
            }
          }
        }

        const onComposerKeyDown = (event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.nativeEvent?.isComposing) {
            if (!canSend) return
            event.preventDefault()
            void run()
          }
        }

        const chooseRoute = (field, value) => {
          const route = parseRouteValue(value)
          if (route === null) return
          setSettings((current) => ({ ...current, [field]: route }))
          setModelNotice('')
        }

        const renderModelSelect = (field, labelKey) => {
          const selected = settings[field]
          const options = []
          if (catalog !== null && Array.isArray(catalog.providers)) {
            for (const provider of catalog.providers) {
              if (!Array.isArray(provider.models) || provider.models.length === 0) continue
              options.push(h(
                'optgroup',
                { key: provider.id, label: provider.name },
                provider.models.map((model) => h('option', { key: `${provider.id}/${model.id}`, value: routeValue({ provider: provider.id, model: model.id }) }, model.name)),
              ))
            }
          }
          return h(
            'label',
            { style: S.field },
            h('span', { style: S.fieldLabel }, t(labelKey)),
            h(
              'select',
              {
                style: { ...S.select, ...(busy || catalog === null ? S.disabledButton : {}) },
                value: routeValue(selected),
                disabled: busy || catalog === null || options.length === 0,
                'aria-label': t(labelKey),
                onChange: (event) => chooseRoute(field, event.target.value),
              },
              routeValue(selected) === '' ? h('option', { value: '' }, catalogLoading ? t('catalogLoading') : '—') : null,
              options,
            ),
          )
        }

        const renderAlert = (text, tone) => {
          const color = tone === 'error'
            ? 'var(--dsw-alias-state-error-primary)'
            : tone === 'warn'
              ? 'var(--dsw-alias-state-warn-primary)'
              : 'var(--dsw-alias-label-secondary)'
          return h(
            'div',
            { role: tone === 'error' ? 'alert' : 'status', style: { ...S.alert, borderLeft: `3px solid ${color}` } },
            h('span', { style: S.alertText }, text),
          )
        }

        const renderBadge = (text, color) => h('span', { style: { ...S.badge, color } }, text)

        const renderPending = () => {
          const label = phase === 'input' ? t('phaseInput') : phase === 'answer' ? t('phaseAnswer') : t('phaseOutput')
          return h(
            'div',
            { role: 'status', 'aria-live': 'polite', style: S.pendingCard },
            h('span', { className: 'ru-en-bridge-spinner', 'aria-hidden': 'true', style: S.spinner }),
            h(
              'div',
              { style: { minWidth: 0 } },
              h('div', { style: { fontSize: 13, lineHeight: '20px', fontWeight: 600 } }, label),
              h('div', { style: { ...S.note, marginTop: 2 } }, t('pendingHint')),
            ),
          )
        }

        const renderTurn = (turn) => {
          const rawUnexpected = turn.rawLanguage !== 'en'
          const rawColor = rawUnexpected ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-brand-primary)'
          const translationPending = turn.translationPending === true
          const translationStopped = turn.translationError === 'interrupted'
          const translationFailed = translationStopped || (typeof turn.translationError === 'string' && turn.translationError !== '')
          const needsTranslation = turn.rawLanguage !== 'ru' && turn.rawLanguage !== 'none'
          const translationIncomplete = translationPending || translationFailed
          const translationMismatch = !translationIncomplete && needsTranslation && turn.translationLanguage !== 'ru'
          const translationColor = translationPending
            ? 'var(--dsw-alias-label-secondary)'
            : translationFailed
              ? 'var(--dsw-alias-state-error-primary)'
              : translationMismatch
                ? 'var(--dsw-alias-state-warn-primary)'
                : turn.translationLanguage === 'ru'
                  ? 'var(--dsw-alias-state-success-primary)'
                  : 'var(--dsw-alias-label-secondary)'
          const translationBadge = translationPending
            ? t('translationInProgressShort')
            : translationFailed
              ? t('translationErrorShort')
              : languageLabel(turn.translationLanguage ?? turn.rawLanguage, t)
          const isOriginalShown = showOriginal[turn.id] === true
          const canShowOriginal = turn.raw !== turn.translated && !translationIncomplete
          const originalId = `ru-en-original-${turn.id}`
          const copied = copyState.id === turn.id ? copyState : null

          return h(
            'article',
            { key: turn.id, style: S.turn, 'aria-label': t('rawAnswer') },
            h(
              'div',
              { style: S.userRow },
              h('div', { style: S.roleLabel }, t('user')),
              h('div', { style: S.userBubble }, turn.ruInput),
              turn.enPrompt === '' ? null : h(
                'details',
                { style: S.promptDetails },
                h('summary', { style: S.promptSummary }, t('promptForModel')),
                h('pre', { style: S.codeBox }, turn.enPrompt),
              ),
            ),
            h(
              'div',
              { style: S.answerCard },
              h(
                'div',
                { style: S.answerHead },
                h(
                  'div',
                  { style: S.badges },
                  renderBadge(`${t('rawAnswer')}: ${languageLabel(turn.rawLanguage, t)}`, rawColor),
                  renderBadge(`${t('translation')}: ${translationBadge}`, translationColor),
                ),
                h(
                  'div',
                  { style: S.answerActions },
                  canShowOriginal ? h('button', {
                    type: 'button',
                    style: S.linkButtonMuted,
                    'aria-expanded': isOriginalShown,
                    'aria-controls': originalId,
                    onClick: () => setShowOriginal((current) => ({ ...current, [turn.id]: !isOriginalShown })),
                  }, isOriginalShown ? t('hideOriginal') : t('showOriginal')) : null,
                  h('button', {
                    type: 'button',
                    style: S.linkButton,
                    onClick: () => void copyAnswer(turn),
                  }, copied === null ? t('copy') : copied.ok ? t('copied') : t('copyFailed')),
                ),
              ),
              rawUnexpected ? h('p', { style: { ...S.note, color: 'var(--dsw-alias-state-warn-primary)' } }, t('unexpectedLanguage')) : null,
              bodyShowsRaw(turn) ? h('pre', { style: S.answerText }, turn.raw) : h('div', { style: S.answerText }, turn.translated),
              translationFailed ? h('p', { style: { ...S.note, color: 'var(--dsw-alias-state-error-primary)' } }, translationStopped ? t('translationStopped') : `${t('translationFailed')} ${turn.translationError}`) : null,
              translationMismatch ? h('p', { style: { ...S.note, color: 'var(--dsw-alias-state-warn-primary)' } }, t('unexpectedTranslation')) : null,
              !needsTranslation && turn.rawLanguage === 'ru' && !translationFailed ? h('p', { style: S.note }, t('alreadyRussian')) : null,
              turn.truncated === true ? h('p', { style: { ...S.note, color: 'var(--dsw-alias-state-warn-primary)' } }, t('truncated')) : null,
              isOriginalShown && canShowOriginal ? h(
                'div',
                { id: originalId, style: S.original },
                h('div', { style: S.originalLabel }, `${t('rawAnswer')} · ${languageLabel(turn.rawLanguage, t)}`),
                h('pre', { style: S.codeBox }, turn.raw),
              ) : null,
            ),
          )
        }

        /**
         * While translation is pending or has failed/stopped, the body is the
         * raw source text; do not repeat it in an additional Original
         * disclosure. A successful translation stays visible as the body while
         * the Original button reveals the source text underneath it.
         *
         * @param {any} turn - displayed turn.
         * @returns {boolean} whether the body should show raw text.
         */
        function bodyShowsRaw(turn) {
          const pending = turn.translationPending === true
          const failed = typeof turn.translationError === 'string' && turn.translationError !== ''
          return pending || failed
        }

        const limit = catalog?.limits?.maxInputChars ?? DEFAULT_MAX_INPUT
        const draftLength = draft.trim().length
        const overLimit = draftLength > limit
        const canSend = settings.enabled && !busy && draftLength > 0 && !overLimit
          && settings.translator !== null && settings.main !== null && catalog !== null && catalogError === ''
        const span = draftLength.toLocaleString()
        const limitText = limit.toLocaleString()
        const catalogEmpty = catalog !== null && !catalogLoading && Array.isArray(catalog.providers)
          && catalog.providers.every((provider) => !Array.isArray(provider.models) || provider.models.length === 0)
        const switchLabel = settings.enabled ? t('enable') : t('disable')

        return h(
          'div',
          { className: 'ru-en-bridge-page', style: S.page },
          h('style', null, CSS),
          h(
            'div',
            { className: 'ru-en-bridge-shell', style: S.shell },
            h(
              'header',
              { style: S.top },
              h(
                'div',
                { style: S.headerRow },
                h(
                  'div',
                  { style: S.titleWrap },
                  h('div', { style: S.mark }, h(BridgeMark, { size: 22, active: true })),
                  h(
                    'div',
                    { style: { minWidth: 0 } },
                    h('h1', { style: S.title }, t('panel')),
                    h('p', { style: S.subtitle }, t('subtitle')),
                  ),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'switch',
                    'aria-checked': settings.enabled,
                    'aria-label': t('toggleAria'),
                    onClick: toggleEnabled,
                    style: S.switchButton,
                  },
                  h(
                    'span',
                    {
                      'aria-hidden': 'true',
                      style: { ...S.switchTrack, background: settings.enabled ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-border-l2)' },
                    },
                    h('span', { style: { ...S.switchKnob, transform: settings.enabled ? 'translateX(12px)' : 'translateX(0)' } }),
                  ),
                  h('span', null, switchLabel),
                ),
              ),
              h(
                'details',
                { style: S.settings },
                h('summary', { style: S.summary }, t('modelSettings')),
                h(
                  'div',
                  { style: S.settingsBody },
                  renderModelSelect('translator', 'translatorModel'),
                  renderModelSelect('main', 'mainModel'),
                  h('p', { style: { ...S.note, gridColumn: '1 / -1' } }, t('modelHint')),
                ),
              ),
              catalogError !== '' ? h(
                'div',
                { role: 'alert', style: { ...S.alert, borderLeft: '3px solid var(--dsw-alias-state-error-primary)' } },
                h('span', { style: S.alertText }, `${t('catalogError')} ${catalogError}`),
                h('button', { type: 'button', style: S.linkButton, onClick: () => setReloadTick((value) => value + 1) }, t('retry')),
              ) : null,
              catalogEmpty ? renderAlert(t('catalogEmpty'), 'warn') : null,
              modelNotice !== '' ? renderAlert(modelNotice, 'info') : null,
              !settings.enabled ? renderAlert(t('disabledNotice'), 'info') : null,
            ),
            turns.length > 0 ? h(
              'div',
              { style: S.historyBar },
              h('span', { style: S.historyBarTitle }, t('conversation')),
              h('button', { type: 'button', style: S.linkButtonMuted, onClick: clearDialog }, t('newDialog')),
            ) : null,
            h(
              'main',
              { ref: scrollRef, className: 'ru-en-bridge-history', style: S.history, 'aria-live': 'polite' },
              turns.length === 0 && !busy ? h(
                'section',
                { style: S.empty },
                h('h2', { style: S.emptyTitle }, t('emptyTitle')),
                h('p', { style: S.emptyBody }, t('emptyBody')),
                h('p', { style: S.emptyNote }, t('emptyNote')),
              ) : turns.map((turn) => renderTurn(turn)),
              busy ? renderPending() : null,
            ),
            h(
              'footer',
              { style: S.composer },
              error !== '' ? renderAlert(error, 'error') : null,
              h(
                'div',
                { style: S.composerCard },
                h('textarea', {
                  style: { ...S.textarea, ...(!settings.enabled ? S.disabledButton : {}) },
                  rows: 3,
                  value: draft,
                  placeholder: t('placeholder'),
                  'aria-label': t('placeholder'),
                  disabled: !settings.enabled,
                  onChange: (event) => setDraft(event.target.value),
                  onKeyDown: onComposerKeyDown,
                }),
                h(
                  'div',
                  { style: S.composerRow },
                  h('span', { style: S.hint }, t('inputHint')),
                  h(
                    'div',
                    { style: S.composerRight },
                    h('span', {
                      style: { ...S.count, ...(overLimit ? { color: 'var(--dsw-alias-state-error-primary)' } : {}) },
                    }, `${span} / ${limitText}`),
                    busy
                      ? h('button', { type: 'button', style: S.stopButton, onClick: stopRunning }, t('stop'))
                      : h('button', {
                        type: 'button',
                        style: { ...S.primaryButton, ...(!canSend ? S.disabledButton : {}) },
                        disabled: !canSend,
                        onClick: () => void run(),
                      }, t('send')),
                  ),
                ),
              ),
              h('p', { style: S.storageNote }, t('storageNote')),
            ),
          ),
        )
      }
    }

    /**
     * Register dictionaries, the left-sidebar entry, and the main page.
     *
     * @param {any} ctx - Client Cordis context.
     * @returns {void}
     */
    function apply(ctx) {
      const addDictionary = (locale, dictionary) => ctx.effect(() => {
        try {
          return ctx.locale.register(NS, locale, dictionary)
        } catch {
          return () => {}
        }
      }, `ru-en-bridge: ${locale} dictionary`)
      addDictionary('en', en)
      addDictionary('ru', ru)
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
        order: 26,
        locale: NS,
        label: () => t('panel'),
      }, BridgeMark))

      // Per-session bridge: composer icon, original-prompt decoration, and
      // the Russian translation of a completed Turn's final answer.
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'ru-en-bridge',
        order: 30,
        locale: NS,
        label: () => t('panel'),
      }, SessionBridgeToggle))
      ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({
        name: 'conversation.chat.user.before',
        locale: NS,
        select: (owner) => {
          if (owner === null || owner === undefined || owner.kind !== 'user') return null
          const marker = owner.source?.ruEnBridge
          if (marker === null || marker === undefined || typeof marker !== 'object') return null
          if (typeof marker.original !== 'string' || marker.original.trim() === '') return null
          return { original: marker.original }
        },
      }, UserOriginalBlock))
      ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
        name: 'conversation.chat.turnTail',
        id: 'ru-en-bridge-answer',
        order: 10,
        locale: NS,
      }, AnswerTranslationTail))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
