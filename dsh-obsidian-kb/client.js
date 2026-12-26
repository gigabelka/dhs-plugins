/**
 * Obsidian knowledge base — browser half.
 *
 * Three visible pieces, all inside slots the host already allocates:
 *
 * 1. `conversation.input.left` — a book icon with a knowledge-base source
 *    popover in the composer tool row. The chosen source is stored per
 *    Session; "Do not use" turns the knowledge base off for that Session.
 * 2. `tool.call.toolview` — dedicated result cards for `kb_search` and
 *    `kb_read` that say whether material came from the base and from which
 *    note. They read the compact `meta.kb` written by the Host tool.
 * 3. `conversation.chat.turnTail` — a per-turn badge that summarises whether
 *    the answer used the knowledge base, found nothing, or did not use it.
 *
 * @module @local/dsh-obsidian-kb/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-obsidian-kb',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React

    const NS = 'obsidianKb'
    const API_BASE = '/api/dsh-obsidian-kb'
    const CACHE_PREFIX = 'dsh-obsidian-kb:selection:'
    const MODEL_PANEL_ID = '@local/dsh-obsidian-kb/model'

    const en = {
      kbTitle: 'Knowledge base',
      sourceLabel: 'Knowledge base source',
      sourceOption: '{label} · {count}',
      offOption: 'Do not use the knowledge base',
      loading: 'Loading knowledge base…',
      loadFailed: 'Could not load the knowledge base',
      retry: 'Retry',
      unavailable: 'Knowledge base is unavailable: {message}',
      noSources: 'No Markdown notes found',
      offHint: 'answers do not use the knowledge base',
      tooltipSource: 'Knowledge base: {label} · {count}. Click to change.',
      tooltipOff: 'Knowledge base: off. Click to select bases.',
      tooltipLoading: 'Knowledge base · loading…',
      tooltipError: 'Knowledge base · error: {message}',
      tooltipUnavailable: 'Knowledge base · {message}',
      tooltipMissing: 'Knowledge base · source unavailable: {id}',
      tooltipSaving: 'Knowledge base · saving…',
      preparingSearch: 'Preparing knowledge base search…',
      searchingIn: 'Searching the knowledge base: {query}',
      readingNote: 'Reading a knowledge base note…',
      readingPath: 'Knowledge base note: {path}',
      badgeFromKb: 'From the knowledge base',
      badgeFoundKb: 'Found in the knowledge base',
      badgeEmpty: 'No matches in the knowledge base for this query',
      badgeInvalidQuery: 'Empty knowledge base query',
      badgeDisabled: 'Knowledge base is off',
      badgeUnavailable: 'Knowledge base is unavailable',
      badgeError: 'Knowledge base error',
      badgeDocument: 'Knowledge base result',
      badgeNoteMissing: 'Note not found in the knowledge base',
      badgeNotSelected: 'Note is outside the selected source',
      queryLabel: 'Query: {query}',
      hitsCount: 'Top matches: {count}',
      emptyHint: 'No notes in the selected sources matched this query. Matching is by words, not meaning: try synonyms or a shorter query. Only after that conclude the knowledge base has no material.',
      disabledHint: 'Select at least one base in the source popover in the composer tool row.',
      invalidQueryHint: 'The query contains only common words or no meaningful terms. Add a keyword that describes the topic.',
      readWindow: 'Lines {from}–{to} of {total}',
      notSelectedDetail: 'The picker selects another source; search again inside it.',
      saving: 'Saving…',
      missingSourceOption: 'Source unavailable: {id}',
      turnRead: 'Knowledge base note read: {sources}',
      turnFound: 'Knowledge base search found: {sources}',
      turnEmpty: 'Knowledge base: no matches for this query',
      turnOff: 'Knowledge base is off',
      turnError: 'Knowledge base request failed',
      turnNone: 'Knowledge base not used in this turn',
      turnTitles: '{count} notes: {titles}',
      unknownError: 'Unknown error',
      errorText: 'The knowledge base tool failed: {message}',
      rawPreview: 'Result text',
      tooltipSelected: 'Knowledge base: {labels}. Click to change.',
      activeHintCount: 'Selected bases: {count}. They are used by the KB subagent.',
      missingSourcesHint: 'Some selected bases are no longer in the vault: {ids}. Select the bases again.',
      modelPanel: 'Knowledge base',
      modelTitle: 'Model for the knowledge-base subagent',
      modelIntro: 'Every kb_ask call starts a fresh knowledge-base subagent with this model. The main session model does not change.',
      modelScopeNote: 'The choice applies to all sessions and is stored as a plugin setting.',
      modelSelectLabel: 'Subagent model',
      modelLoading: 'Loading models…',
      modelLoadFailed: 'Could not load models: {message}',
      modelSaving: 'Saving…',
      modelSavedOverride: 'Selected: {model}',
      modelSavedInherited: 'The KB subagent inherits the main session model.',
      modelNoModels: 'No models are available in the live DSH catalog.',
      modelUnavailableProvider: 'Unavailable',
      inheritOption: 'Same as the main session',
      modelHint: 'The selected model is used by every KB subagent. Reasoning effort follows the selected model default.',
      modelSaveFailed: 'Could not save the model: {message}',
      badgeAsk: 'Knowledge base answer',
      badgeAskEmpty: 'No material in the knowledge base for this question',
      badgeInvalidQuestion: 'Empty knowledge-base question',
      askPreparing: 'Knowledge-base subagent is researching…',
      askCitations: 'Sources and citations: {count}',
      askNoCitations: 'The subagent returned no verified citations.',
      askWarning: 'Note: {text}',
      askEmptyFallback: 'No material was found in the selected bases. Do not present general knowledge as the contents of the knowledge base.',
      invalidQuestionHint: 'Ask one specific question with keywords.',
      turnAskFound: 'Knowledge-base subagent answered: {sources}',
    }

    const ru = {
      kbTitle: 'База знаний',
      sourceLabel: 'Источник базы знаний',
      sourceOption: '{label} · {count}',
      offOption: 'Не использовать базу знаний',
      loading: 'Загружаю базу знаний…',
      loadFailed: 'Не удалось загрузить базу знаний',
      retry: 'Повторить',
      unavailable: 'База знаний недоступна: {message}',
      noSources: 'Заметки Markdown не найдены',
      offHint: 'ответы без базы знаний',
      tooltipSource: 'База знаний: {label} · {count}. Нажмите, чтобы изменить.',
      tooltipOff: 'База знаний выключена. Нажмите, чтобы выбрать базы.',
      tooltipLoading: 'База знаний · загружаю…',
      tooltipError: 'База знаний · ошибка: {message}',
      tooltipUnavailable: 'База знаний · {message}',
      tooltipMissing: 'База знаний · источник недоступен: {id}',
      tooltipSaving: 'База знаний · сохраняю…',
      preparingSearch: 'Подготовка поиска по базе знаний…',
      searchingIn: 'Поиск в базе знаний: {query}',
      readingNote: 'Чтение заметки из базы знаний…',
      readingPath: 'Заметка из базы знаний: {path}',
      badgeFromKb: 'Из базы знаний',
      badgeFoundKb: 'Найдено в базе знаний',
      badgeEmpty: 'В базе знаний нет совпадений по запросу',
      badgeInvalidQuery: 'Пустой запрос к базе знаний',
      badgeDisabled: 'База знаний выключена',
      badgeUnavailable: 'База знаний недоступна',
      badgeError: 'Ошибка базы знаний',
      badgeDocument: 'Результат из базы знаний',
      badgeNoteMissing: 'Заметка не найдена в базе знаний',
      badgeNotSelected: 'Заметка вне выбранного источника',
      queryLabel: 'Запрос: {query}',
      hitsCount: 'Лучших совпадений: {count}',
      emptyHint: 'В выбранных источниках нет заметок, совпадающих с запросом. Поиск идёт по словам, а не по смыслу: попробуйте синонимы или более короткий запрос. Только после этого делайте вывод, что материала в базе нет.',
      disabledHint: 'Отметьте хотя бы одну базу в поповере по иконке книги в нижней строке композера.',
      invalidQueryHint: 'В запросе только служебные слова или нет содержательных слов. Добавьте ключевое слово, описывающее тему.',
      readWindow: 'Строки {from}–{to} из {total}',
      notSelectedDetail: 'В переключателе выбран другой источник — выполните поиск внутри него.',
      saving: 'Сохраняю…',
      missingSourceOption: 'Источник недоступен: {id}',
      turnRead: 'Прочитана заметка из базы знаний: {sources}',
      turnFound: 'Поиск по базе знаний нашёл материалы: {sources}',
      turnEmpty: 'База знаний: по этому запросу совпадений нет',
      turnOff: 'База знаний выключена',
      turnError: 'Не удалось обратиться к базе знаний',
      turnNone: 'База знаний в этом ответе не использовалась',
      turnTitles: 'Заметок: {count} — {titles}',
      unknownError: 'Неизвестная ошибка',
      errorText: 'Ошибка инструмента базы знаний: {message}',
      rawPreview: 'Текст результата',
      tooltipSelected: 'База знаний: {labels}. Нажмите, чтобы изменить.',
      activeHintCount: 'Выбрано баз: {count}. Они используются KB-субагентом.',
      missingSourcesHint: 'Часть выбранных баз больше не найдена: {ids}. Отметьте базы заново.',
      modelPanel: 'База знаний',
      modelTitle: 'Модель KB-субагента',
      modelIntro: 'Каждый вызов kb_ask запускает нового KB-субагента с этой моделью. Модель основной сессии не меняется.',
      modelScopeNote: 'Выбор действует для всех сессий и хранится как настройка плагина.',
      modelSelectLabel: 'Модель субагента',
      modelLoading: 'Загружаю модели…',
      modelLoadFailed: 'Не удалось загрузить модели: {message}',
      modelSaving: 'Сохраняю…',
      modelSavedOverride: 'Выбрано: {model}',
      modelSavedInherited: 'KB-субагент наследует модель основной сессии.',
      modelNoModels: 'В живом каталоге DSH нет доступных моделей.',
      modelUnavailableProvider: 'Недоступен',
      inheritOption: 'Как в основной сессии',
      modelHint: 'Выбранная модель используется всеми KB-субагентами. Уровень рассуждений берётся по умолчанию для выбранной модели.',
      modelSaveFailed: 'Не удалось сохранить модель: {message}',
      badgeAsk: 'Ответ из базы знаний',
      badgeAskEmpty: 'В базе знаний нет материала по этому вопросу',
      badgeInvalidQuestion: 'Пустой вопрос к базе знаний',
      askPreparing: 'KB-субагент ищет ответ…',
      askCitations: 'Источники и цитаты: {count}',
      askNoCitations: 'Субагент не привёл подтверждённых цитат.',
      askWarning: 'Примечание: {text}',
      askEmptyFallback: 'В выбранных базах материала не нашлось. Не выдавайте общие знания за содержимое базы знаний.',
      invalidQuestionHint: 'Задайте один конкретный вопрос с ключевыми словами.',
      turnAskFound: 'KB-субагент ответил: {sources}',
    }

    const zh = {
      kbTitle: '知识库',
      sourceLabel: '知识库来源',
      sourceOption: '{label} · {count}',
      offOption: '不使用知识库',
      loading: '正在加载知识库…',
      loadFailed: '无法加载知识库',
      retry: '重试',
      unavailable: '知识库不可用：{message}',
      noSources: '未找到 Markdown 笔记',
      offHint: '回答不使用知识库',
      tooltipSource: '知识库：{label} · {count}。点击更改。',
      tooltipOff: '知识库已关闭。点击选择知识库。',
      tooltipLoading: '知识库 · 正在加载…',
      tooltipError: '知识库 · 错误：{message}',
      tooltipUnavailable: '知识库 · {message}',
      tooltipMissing: '知识库 · 来源不可用：{id}',
      tooltipSaving: '知识库 · 正在保存…',
      preparingSearch: '正在准备知识库搜索…',
      searchingIn: '在知识库中搜索：{query}',
      readingNote: '正在读取知识库笔记…',
      readingPath: '知识库笔记：{path}',
      badgeFromKb: '来自知识库',
      badgeFoundKb: '在知识库中找到',
      badgeEmpty: '知识库中没有匹配此查询的结果',
      badgeInvalidQuery: '知识库查询为空',
      badgeDisabled: '知识库已关闭',
      badgeUnavailable: '知识库不可用',
      badgeError: '知识库错误',
      badgeDocument: '知识库结果',
      badgeNoteMissing: '知识库中未找到该笔记',
      badgeNotSelected: '笔记不在所选来源中',
      queryLabel: '查询：{query}',
      hitsCount: '最佳匹配：{count}',
      emptyHint: '所选来源中没有与此查询匹配的笔记。搜索按词匹配而非语义：请尝试同义词或更短的查询，仍无结果时再判断知识库中没有相关材料。',
      disabledHint: '请在输入框下方工具栏的书本图标中选择至少一个知识库。',
      invalidQueryHint: '查询只包含常见词或没有有意义的词，请加上描述主题的关键词。',
      readWindow: '第 {from}–{to} 行，共 {total} 行',
      notSelectedDetail: '选择器选中了其他来源，请在其中重新搜索。',
      saving: '正在保存…',
      missingSourceOption: '来源不可用：{id}',
      turnRead: '已读取知识库笔记：{sources}',
      turnFound: '知识库搜索找到：{sources}',
      turnEmpty: '知识库：此查询没有匹配结果',
      turnOff: '知识库已关闭',
      turnError: '知识库请求失败',
      turnNone: '本轮未使用知识库',
      turnTitles: '{count} 篇笔记：{titles}',
      unknownError: '未知错误',
      errorText: '知识库工具出错：{message}',
      rawPreview: '结果文本',
      tooltipSelected: '知识库：{labels}。点击更改。',
      activeHintCount: '已选择 {count} 个知识库，供知识库子代理使用。',
      missingSourcesHint: '部分已选知识库已不存在：{ids}。请重新选择。',
      modelPanel: '知识库',
      modelTitle: '知识库子代理模型',
      modelIntro: '每次 kb_ask 调用都会用这个模型启动新的知识库子代理；主会话模型不会改变。',
      modelScopeNote: '该选择对所有会话生效，并保存为插件设置。',
      modelSelectLabel: '子代理模型',
      modelLoading: '正在加载模型…',
      modelLoadFailed: '无法加载模型：{message}',
      modelSaving: '正在保存…',
      modelSavedOverride: '已选择：{model}',
      modelSavedInherited: '知识库子代理继承主会话模型。',
      modelNoModels: '当前 DSH 模型目录中没有可用模型。',
      modelUnavailableProvider: '不可用',
      inheritOption: '与主会话相同',
      modelHint: '所选模型用于所有知识库子代理。推理强度使用所选模型的默认值。',
      modelSaveFailed: '无法保存模型：{message}',
      badgeAsk: '知识库回答',
      badgeAskEmpty: '知识库中没有该问题的材料',
      badgeInvalidQuestion: '知识库问题为空',
      askPreparing: '知识库子代理正在查找…',
      askCitations: '来源与引文：{count}',
      askNoCitations: '子代理未提供可验证的引文。',
      askWarning: '注意：{text}',
      askEmptyFallback: '在所选知识库中没有找到材料。不要把通用知识当作知识库内容。',
      invalidQuestionHint: '请提出一个带关键词的具体问题。',
      turnAskFound: '知识库子代理已回答：{sources}',
    }

    const STYLES = `
.dsh-okb-hero{position:relative;display:inline-flex;align-items:center;flex:none}
.dsh-okb-trigger{position:relative;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;transition:background-color 120ms ease,color 120ms ease}
.dsh-okb-trigger svg{display:block;flex:none;width:18px;height:18px}
@media (hover:hover){.dsh-okb-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.dsh-okb-trigger:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.dsh-okb-trigger:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.dsh-okb-trigger[data-active="true"]{color:var(--dsw-alias-state-business-primary)}
.dsh-okb-trigger[data-missing="true"]{color:var(--dsw-alias-state-warn-primary)}
.dsh-okb-trigger[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
.dsh-okb-trigger[data-busy="true"]{opacity:.6;cursor:default}
.dsh-okb-trigger::after{content:'';display:none;position:absolute;top:5px;right:5px;box-sizing:border-box;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.dsh-okb-trigger[data-active="true"]::after{display:block}
.dsh-okb-trigger[data-missing="true"]::after{display:block;background:var(--dsw-alias-state-warn-primary)}
.dsh-okb-trigger[data-error="true"]::after{display:block;background:var(--dsw-alias-state-error-primary)}
.dsh-okb-trigger[data-busy="true"]::after{display:block;border:1.5px solid currentColor;background:transparent}
.dsh-okb-tip{position:absolute;left:0;bottom:calc(100% + 8px);z-index:100;box-sizing:border-box;width:max-content;max-width:min(260px,calc(100vw - 24px));padding:4px 8px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-tooltip-bg);color:var(--dsw-alias-tooltip-label);font-family:var(--dsw-font-family,inherit);font-size:12px;line-height:18px;font-weight:400;text-align:left;white-space:normal;overflow-wrap:break-word;pointer-events:none;opacity:0;visibility:hidden;transform:translateY(4px);transition:opacity 120ms ease,transform 120ms ease}
.dsh-okb-hero:hover .dsh-okb-tip,.dsh-okb-trigger:focus-visible + .dsh-okb-tip{opacity:1;visibility:visible;transform:translateY(0)}
.dsh-okb-hero[data-open="true"] .dsh-okb-tip{opacity:0;visibility:hidden}
.dsh-okb-popover{position:absolute;left:0;bottom:calc(100% + 8px);z-index:110;box-sizing:border-box;width:min(310px,calc(100vw - 24px));max-height:min(360px,60vh);overflow-y:auto;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-soft,none);font-family:var(--dsw-font-family,inherit);font-size:12px;line-height:18px}
.dsh-okb-popover-title{padding:2px 6px 6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsh-okb-options{display:flex;flex-direction:column;gap:1px}
.dsh-okb-option{display:flex;align-items:flex-start;gap:7px;box-sizing:border-box;padding:5px 6px;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-primary);cursor:pointer;overflow-wrap:anywhere}
.dsh-okb-option:hover:not([data-disabled="true"]){background:var(--dsw-alias-interactive-bg-hover)}
.dsh-okb-option[data-selected="true"]{background:var(--dsw-alias-state-business-tertiary);color:var(--dsw-alias-state-business-primary)}
.dsh-okb-option[data-disabled="true"]{opacity:.65;cursor:default}
.dsh-okb-option input{box-sizing:border-box;flex:none;width:14px;height:14px;margin:2px 0 0;accent-color:var(--dsw-alias-state-business-primary);cursor:inherit}
.dsh-okb-option span{min-width:0}
.dsh-okb-panel-hint{padding:6px 6px 2px;border-top:1px solid var(--dsw-alias-border-l1);margin-top:5px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dsh-okb-panel-status{padding:4px 6px 7px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-okb-panel-status[role="alert"]{color:var(--dsw-alias-state-error-primary)}
.dsh-okb-panel-action{margin:0 6px 2px;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);padding:3px 9px;cursor:pointer}
.dsh-okb-panel-action:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsh-okb-panel-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
@media (prefers-reduced-motion:reduce){.dsh-okb-trigger,.dsh-okb-tip{transition:none}}
.dsh-okb-card{display:flex;flex-direction:column;gap:7px;box-sizing:border-box;min-width:0;padding:9px 12px;border:1px solid var(--dsw-alias-border-l1);border-left-width:3px;border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
.dsh-okb-card[data-tone="good"]{border-left-color:var(--dsw-alias-state-success-primary)}
.dsh-okb-card[data-tone="warn"]{border-left-color:var(--dsw-alias-state-warn-primary)}
.dsh-okb-card[data-tone="bad"]{border-left-color:var(--dsw-alias-state-error-primary)}
.dsh-okb-card[data-tone="muted"]{border-left-color:var(--dsw-alias-border-l2)}
.dsh-okb-cardhead{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.dsh-okb-cardicon{display:inline-flex;align-items:center;color:var(--dsw-alias-label-secondary);flex:none}
.dsh-okb-card[data-tone="good"] .dsh-okb-cardicon{color:var(--dsw-alias-state-success-primary)}
.dsh-okb-card[data-tone="warn"] .dsh-okb-cardicon{color:var(--dsw-alias-state-warn-primary)}
.dsh-okb-card[data-tone="bad"] .dsh-okb-cardicon{color:var(--dsw-alias-state-error-primary)}
.dsh-okb-cardtitle{font-weight:600;font-size:12.5px;overflow-wrap:anywhere}
.dsh-okb-cardtag{font-size:11px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);border-radius:99px;padding:1px 7px;overflow-wrap:anywhere;max-width:100%}
.dsh-okb-query,.dsh-okb-count,.dsh-okb-msg{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;white-space:pre-wrap}
.dsh-okb-hits{list-style:none;display:flex;flex-direction:column;gap:7px;margin:0;padding:0}
.dsh-okb-hit{padding-top:7px;border-top:1px solid var(--dsw-alias-border-l1);min-width:0}
.dsh-okb-hit:first-child{padding-top:0;border-top:none}
.dsh-okb-hittitle{font-weight:600;font-size:13px;overflow-wrap:anywhere}
.dsh-okb-hitmeta{font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-okb-snippet{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px;overflow-wrap:anywhere}
.dsh-okb-notetitle{font-weight:600;font-size:13px;overflow-wrap:anywhere}
.dsh-okb-turn{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;max-width:100%;padding:2px 0;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.dsh-okb-turn[data-state="used"],.dsh-okb-turn[data-state="found"],.dsh-okb-turn[data-state="answered"]{color:var(--dsw-alias-label-primary)}
.dsh-okb-turn-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}
.dsh-okb-turn[data-state="used"] .dsh-okb-turn-dot,.dsh-okb-turn[data-state="found"] .dsh-okb-turn-dot,.dsh-okb-turn[data-state="answered"] .dsh-okb-turn-dot{background:var(--dsw-alias-state-success-primary)}
.dsh-okb-turn[data-state="empty"] .dsh-okb-turn-dot{background:var(--dsw-alias-state-warn-primary)}
.dsh-okb-turn[data-state="error"] .dsh-okb-turn-dot{background:var(--dsw-alias-state-error-primary)}
.dsh-okb-turn-titles{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-okb-answer{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-okb-warning{font-size:11px;line-height:16px;color:var(--dsw-alias-state-warn-primary);overflow-wrap:anywhere}
.dsh-okb-page{display:flex;flex-direction:column;gap:14px;box-sizing:border-box;width:100%;max-width:760px;margin:0 auto;padding:24px;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family,inherit);font-size:14px;line-height:1.5}
.dsh-okb-page-title{margin:0;font-size:20px;font-weight:600;line-height:1.3}
.dsh-okb-page-note{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-okb-page-card{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dsh-okb-page-field{display:flex;flex-direction:column;gap:6px;max-width:520px;min-width:0}
.dsh-okb-page-field-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dsh-okb-page-select{box-sizing:border-box;width:100%;min-width:0;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.dsh-okb-page-status{font-size:12px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-okb-page-status[role="alert"]{color:var(--dsw-alias-state-error-primary)}
.dsh-okb-page-warning{font-size:12px;line-height:1.45;color:var(--dsw-alias-state-warn-primary);overflow-wrap:anywhere}
.dsh-okb-page-actions{display:flex;gap:8px;flex-wrap:wrap}
.dsh-okb-page-button{padding:4px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.dsh-okb-page-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dsh-okb-page-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsh-okb-page-button:disabled{opacity:.6;cursor:default}
`

    /** @param {{size?: number}} props @returns {any} original book glyph. */
    function BookGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
      h('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z' }),
      h('path', { d: 'M4 18.5A2.5 2.5 0 0 1 6.5 16H20' }),
      h('path', { d: 'M8 7.5h7M8 11h5' }))
    }

    /** @param {any} t @param {string} key @param {Record<string, string>} vars @returns {string} */
    function fmt(t, key, vars) {
      let text = String(t(key))
      for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(value)
      return text
    }

    /* ---------------------------------------------------------------------- */
    /* Local API and per-Session cache                                         */
    /* ---------------------------------------------------------------------- */

    /**
     * @param {string} suffix - path below API_BASE.
     * @param {any} body - JSON body.
     * @param {AbortSignal | undefined} signal - abort signal.
     * @returns {Promise<any>} parsed response.
     */
    async function postJson(suffix, body, signal) {
      let response
      try {
        response = await fetch(`${API_BASE}${suffix}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        })
      } catch (error) {
        if (error && error.name === 'AbortError') throw error
        throw new Error('Host is unreachable')
      }
      let data
      try {
        data = await response.json()
      } catch {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!response.ok || data === null || typeof data !== 'object' || data.ok === false) {
        throw new Error(String(data && data.message ? data.message : `HTTP ${response.status}`))
      }
      return data
    }

    /** @param {string} key @returns {string | null} */
    function readCache(key) {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }

    /** @param {string} key @param {string} value */
    function writeCache(key, value) {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        // Private mode or a full quota only loses the cache, not the selection.
      }
    }

    /**
     * Keep only known source ids from a list, preserving order.
     * @param {unknown} value - candidate list.
     * @param {any[]} sources - live sources.
     * @returns {string[]}
     */
    function knownSelection(value, sources) {
      if (!Array.isArray(value)) return []
      const known = new Set(sources.map(source => source.id))
      const result = []
      for (const item of value) {
        if (typeof item !== 'string' || !known.has(item) || result.includes(item)) continue
        result.push(item)
      }
      return result
    }

    /**
     * Read the per-Session cache. Version 1 stored 'all'/'off'/a single id;
     * version 2 stores a JSON array of ids.
     * @param {string | null} raw - cached value.
     * @param {any[]} sources - live sources.
     * @returns {string[] | null} valid selection, or null when the cache is unusable.
     */
    function parseCachedSelection(raw, sources) {
      if (raw === null || raw === undefined || raw === '') return null
      if (raw === 'off') return []
      if (raw === 'all') return sources.map(source => source.id)
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return knownSelection(parsed, sources)
      } catch {
        // Fall through to the legacy single-id form.
      }
      return sources.some(source => source.id === raw) ? [raw] : null
    }

    /** @param {string[]} left @param {string[]} right @returns {boolean} */
    function sameSelection(left, right) {
      if (left.length !== right.length) return false
      const set = new Set(right)
      return left.every(id => set.has(id))
    }

    /** @param {string[]} ids @returns {string} cache value */
    function cacheSelection(ids) {
      return JSON.stringify(ids)
    }

    /* ---------------------------------------------------------------------- */
    /* Source picker in the composer tool row                                 */
    /* ---------------------------------------------------------------------- */

    /**
     * Knowledge-base source selector in the composer tool row. The Host owns
     * the effective selection; this component reads it on mount, offers the
     * available sources in a popover and pushes a change to the Host before
     * showing it as confirmed.
     * @param {any} props - slot props carrying sessionId and t.
     * @returns {any}
     */
    function SourcePicker(props) {
      const { sessionId, t } = props
      const cacheKey = `${CACHE_PREFIX}${String(sessionId)}`
      const [reloadTick, setReloadTick] = useState(0)
      const [view, setView] = useState({ phase: 'loading', data: null, error: '' })
      const [pending, setPending] = useState(false)
      const [open, setOpen] = useState(false)
      const [placement, setPlacement] = useState({ side: 'top', maxHeight: 360 })
      const rootRef = React.useRef(null)
      const triggerRef = React.useRef(null)

      useEffect(() => {
        let cancelled = false
        const controller = new AbortController()
        setView({ phase: 'loading', data: null, error: '' })
        const load = async () => {
          try {
            let data = await postJson('/state', { sessionId }, controller.signal)
            if (!cancelled && data.available && data.explicit !== true) {
              const sources = Array.isArray(data.sources) ? data.sources : []
              const cached = parseCachedSelection(readCache(cacheKey), sources)
              // Host sessions without an explicit choice start off (so a
              // delegated session cannot inherit the parent's bases). The
              // interactive picker turns its own visible default — cached
              // selection or an empty list — into an explicit selection as
              // soon as it mounts. A new session starts without a base.
              const desired = cached === null ? [] : cached
              data = await postJson('/select', { sessionId, selection: desired }, controller.signal)
            }
            if (cancelled) return
            if (data.available) {
              writeCache(cacheKey, cacheSelection(knownSelection(data.selection, Array.isArray(data.sources) ? data.sources : [])))
            }
            setView({ phase: 'ready', data, error: '' })
          } catch (error) {
            if (cancelled || (error && error.name === 'AbortError')) return
            setView({ phase: 'error', data: null, error: error && error.message ? String(error.message) : '' })
          }
        }
        load()
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [sessionId, cacheKey, reloadTick])

      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const updatePlacement = () => {
          const rect = triggerRef.current !== null && typeof triggerRef.current.getBoundingClientRect === 'function'
            ? triggerRef.current.getBoundingClientRect()
            : null
          if (rect === null || typeof window === 'undefined') return
          const gap = 12
          const above = Math.max(0, rect.top - gap)
          const below = Math.max(0, window.innerHeight - rect.bottom - gap)
          const side = above >= below ? 'top' : 'bottom'
          const maxHeight = Math.max(120, Math.min(360, side === 'top' ? above : below))
          setPlacement(previous => previous.side === side && previous.maxHeight === maxHeight
            ? previous
            : { side, maxHeight })
        }
        updatePlacement()
        const onPointerDown = (event) => {
          if (rootRef.current !== null && !rootRef.current.contains(event.target)) setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          if (triggerRef.current !== null && typeof triggerRef.current.focus === 'function') {
            triggerRef.current.focus()
          }
        }
        const onViewportChange = () => updatePlacement()
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', onViewportChange)
          window.addEventListener('scroll', onViewportChange, true)
        }
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', onViewportChange)
            window.removeEventListener('scroll', onViewportChange, true)
          }
        }
      }, [open])

      const changeSource = useCallback(async (next) => {
        const normalized = Array.isArray(next) ? Array.from(new Set(next)) : []
        setPending(true)
        writeCache(cacheKey, cacheSelection(normalized))
        setView(previous => previous.data === null ? previous : {
          ...previous,
          data: {
            ...previous.data,
            selection: normalized,
            missing: normalized.filter(id => !(Array.isArray(previous.data.sources) ? previous.data.sources : []).some(source => source.id === id)),
          },
        })
        try {
          const data = await postJson('/select', { sessionId, selection: normalized })
          writeCache(cacheKey, cacheSelection(knownSelection(data.selection, Array.isArray(data.sources) ? data.sources : [])))
          setView({ phase: 'ready', data, error: '' })
        } catch (error) {
          setView({ phase: 'error', data: null, error: error && error.message ? String(error.message) : '' })
        } finally {
          setPending(false)
        }
      }, [sessionId, cacheKey])

      const safeId = `dsh-okb-source-${String(sessionId).replace(/[^A-Za-z0-9_-]/g, '')}`
      const tipId = `${safeId}-tip`
      const popoverId = `${safeId}-popover`
      const hintId = `${safeId}-hint`
      const loading = view.phase === 'loading'
      const failed = view.phase === 'error'
      let unavailable = false
      let missing = false
      let active = false
      let tooltip = t('tooltipLoading')
      let data = null
      let selectedIds = []
      let missingIds = []
      let selectedSources = []
      if (failed) {
        tooltip = fmt(t, 'tooltipError', { message: view.error || t('unknownError') })
      } else if (!loading) {
        data = view.data
        unavailable = !data.available || !Array.isArray(data.sources) || data.sources.length === 0
        if (unavailable) {
          const message = data.available ? t('noSources') : String(data.error || t('unknownError'))
          tooltip = fmt(t, 'tooltipUnavailable', { message })
        } else {
          selectedIds = knownSelection(data.selection, data.sources)
          const allIds = Array.isArray(data.selection) ? data.selection : selectedIds
          const knownIds = new Set(data.sources.map(source => source.id))
          missingIds = Array.isArray(data.missing)
            ? data.missing.filter(id => typeof id === 'string')
            : allIds.filter(id => !knownIds.has(id))
          missing = missingIds.length > 0
          active = selectedIds.length > 0 && !missing
          selectedSources = data.sources.filter(source => selectedIds.includes(source.id))
          if (missing) {
            tooltip = fmt(t, 'tooltipMissing', { id: missingIds.join(', ') })
          } else if (selectedIds.length === 0) {
            tooltip = t('tooltipOff')
          } else if (selectedIds.length === 1) {
            tooltip = fmt(t, 'tooltipSource', {
              label: String(selectedSources[0]?.label ?? selectedIds[0]),
              count: String(selectedSources[0]?.count ?? 0),
            })
          } else {
            tooltip = fmt(t, 'tooltipSelected', {
              labels: selectedSources.map(source => String(source.label)).join(', '),
            })
          }
        }
      }
      if (pending) tooltip = t('tooltipSaving')
      const busy = loading || pending
      const error = failed || unavailable

      let panel = null
      if (open) {
        let body
        if (loading) {
          body = h('div', { className: 'dsh-okb-panel-status', role: 'status' }, t('loading'))
        } else if (failed) {
          body = h(React.Fragment, null,
            h('div', { className: 'dsh-okb-panel-status', role: 'alert' },
              `${t('loadFailed')}: ${view.error}`),
            h('button', {
              type: 'button',
              className: 'dsh-okb-panel-action',
              onClick: () => setReloadTick(value => value + 1),
            }, t('retry')))
        } else if (unavailable || data === null) {
          const message = data && data.available
            ? t('noSources')
            : String(data?.error || t('unknownError'))
          body = h(React.Fragment, null,
            h('div', { className: 'dsh-okb-panel-status', role: 'alert' },
              fmt(t, 'unavailable', { message })),
            h('button', {
              type: 'button',
              className: 'dsh-okb-panel-action',
              onClick: () => setReloadTick(value => value + 1),
            }, t('retry')))
        } else {
          const options = [
            ...data.sources.map(source => ({
              key: `source:${source.id}`,
              value: source.id,
              label: fmt(t, 'sourceOption', {
                label: String(source.label),
                count: String(source.count ?? 0),
              }),
              selected: selectedIds.includes(source.id),
              disabled: false,
              missing: false,
            })),
            ...missingIds.map(id => ({
              key: `missing:${id}`,
              value: id,
              label: fmt(t, 'missingSourceOption', { id }),
              selected: true,
              disabled: true,
              missing: true,
            })),
            {
              key: 'off',
              value: '',
              label: t('offOption'),
              selected: selectedIds.length === 0 && !missing,
              disabled: false,
              missing: false,
            },
          ]
          body = h(React.Fragment, null,
            h('div', {
              className: 'dsh-okb-options',
              role: 'group',
              'aria-label': t('sourceLabel'),
              'aria-describedby': hintId,
            }, ...options.map(option => h('label', {
              key: option.key,
              className: 'dsh-okb-option',
              'data-selected': option.selected ? 'true' : 'false',
              'data-disabled': option.disabled || pending ? 'true' : 'false',
            },
            h('input', {
              type: 'checkbox',
              value: option.value,
              checked: option.selected,
              disabled: option.disabled || pending,
              onChange: () => {
                if (pending || option.disabled) return
                if (option.key === 'off') {
                  if (selectedIds.length === 0 && missingIds.length === 0) return
                  void changeSource([])
                  return
                }
                if (option.key.startsWith('missing:')) return
                const next = selectedIds.includes(option.value)
                  ? selectedIds.filter(id => id !== option.value)
                  : [...selectedIds, option.value]
                void changeSource(next)
              },
            }),
            h('span', null, option.label)))),
            h('div', {
              id: hintId,
              className: 'dsh-okb-panel-hint',
              'aria-live': 'polite',
            }, pending
              ? t('saving')
              : missing
                ? fmt(t, 'missingSourcesHint', { ids: missingIds.join(', ') })
                : active
                  ? fmt(t, 'activeHintCount', { count: String(selectedIds.length) })
                  : t('offHint')))
        }
        panel = h('div', {
          id: popoverId,
          className: 'dsh-okb-popover',
          role: 'dialog',
          'aria-label': t('sourceLabel'),
          style: {
            bottom: placement.side === 'top' ? 'calc(100% + 8px)' : 'auto',
            top: placement.side === 'bottom' ? 'calc(100% + 8px)' : 'auto',
            maxHeight: `${placement.maxHeight}px`,
          },
        },
        h('div', { className: 'dsh-okb-popover-title' }, t('kbTitle')),
        body)
      }

      return h('span', {
        ref: rootRef,
        className: 'dsh-okb-hero',
        'data-open': open ? 'true' : 'false',
      },
      h('button', {
        ref: triggerRef,
        type: 'button',
        className: 'dsh-okb-trigger',
        'aria-label': t('sourceLabel'),
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': open ? popoverId : undefined,
        'aria-describedby': tipId,
        'aria-busy': busy ? true : undefined,
        'data-active': active ? 'true' : 'false',
        'data-missing': missing ? 'true' : 'false',
        'data-error': error ? 'true' : 'false',
        'data-busy': busy ? 'true' : 'false',
        onClick: () => setOpen(value => !value),
      }, h(BookGlyph, { size: 18 })),
      h('span', { id: tipId, role: 'tooltip', className: 'dsh-okb-tip' }, tooltip),
      panel)
    }

    /* ---------------------------------------------------------------------- */
    /* Left-sidebar model page                                                 */
    /* ---------------------------------------------------------------------- */

    /** @param {any} route @returns {string} select value */
    function modelValue(route) {
      if (route === null || route === undefined) return ''
      if (typeof route.provider !== 'string' || typeof route.model !== 'string') return ''
      return JSON.stringify([route.provider, route.model])
    }

    /** @param {string} value @returns {{provider:string, model:string} | null} */
    function parseModelValue(value) {
      if (typeof value !== 'string' || value === '') return null
      try {
        const parsed = JSON.parse(value)
        if (Array.isArray(parsed) && parsed.length === 2
          && typeof parsed[0] === 'string' && parsed[0] !== ''
          && typeof parsed[1] === 'string' && parsed[1] !== '') {
          return { provider: parsed[0], model: parsed[1] }
        }
      } catch {
        // An unparseable select value is treated as the inherit choice.
      }
      return null
    }

    /** @param {any} data @param {{provider:string, model:string} | null} route @returns {string} */
    function modelDisplayName(data, route) {
      if (route === null) return ''
      const providers = data !== null && data !== undefined && Array.isArray(data.providers) ? data.providers : []
      const provider = providers.find(item => item.id === route.provider)
      const model = provider && Array.isArray(provider.models)
        ? provider.models.find(item => item.id === route.model) : undefined
      return `${String(provider ? provider.name : route.provider)} · ${String(model ? model.name : route.model)}`
    }

    /**
     * Global model selector for the KB subagent, opened from the left sidebar.
     * The value is stored by the Host in the plugin state file.
     * @param {any} props - main-panel slot props carrying t.
     * @returns {any}
     */
    function ModelSettingsPage(props) {
      const t = typeof props?.t === 'function' ? props.t : (key) => en[key] || key
      const [view, setView] = useState({ phase: 'loading', data: null, error: '' })
      const [reloadTick, setReloadTick] = useState(0)
      const [pending, setPending] = useState(false)
      const [notice, setNotice] = useState('')

      useEffect(() => {
        let cancelled = false
        const controller = new AbortController()
        setView({ phase: 'loading', data: null, error: '' })
        postJson('/model', {}, controller.signal).then((data) => {
          if (cancelled) return
          setView({ phase: 'ready', data, error: '' })
        }).catch((error) => {
          if (cancelled || (error && error.name === 'AbortError')) return
          setView({ phase: 'error', data: null, error: error && error.message ? String(error.message) : '' })
        })
        return () => {
          cancelled = true
          controller.abort()
        }
      }, [reloadTick])

      const chooseModel = useCallback(async (value) => {
        const route = parseModelValue(value)
        setPending(true)
        setNotice('')
        try {
          const data = await postJson('/model/select', { selection: route })
          setView({ phase: 'ready', data, error: '' })
          setNotice(route === null
            ? t('modelSavedInherited')
            : fmt(t, 'modelSavedOverride', { model: modelDisplayName(data, route) }))
        } catch (error) {
          setNotice(fmt(t, 'modelSaveFailed', {
            message: error && error.message ? String(error.message) : t('unknownError'),
          }))
        } finally {
          setPending(false)
        }
      }, [t])

      let content
      if (view.phase === 'loading') {
        content = h('div', { className: 'dsh-okb-page-status', role: 'status' }, t('modelLoading'))
      } else if (view.phase === 'error') {
        content = h(React.Fragment, null,
          h('div', { className: 'dsh-okb-page-status', role: 'alert' },
            fmt(t, 'modelLoadFailed', { message: view.error || t('unknownError') })),
          h('button', {
            type: 'button',
            className: 'dsh-okb-page-button',
            onClick: () => setReloadTick(value => value + 1),
          }, t('retry')))
      } else {
        const data = view.data
        const providers = Array.isArray(data.providers) ? data.providers : []
        const groups = providers.filter(provider => Array.isArray(provider.models) && provider.models.length > 0)
        const selectedValue = modelValue(data.selection)
        const currentLabel = data.selection === null
          ? t('modelSavedInherited')
          : fmt(t, 'modelSavedOverride', { model: modelDisplayName(data, data.selection) })
        content = h(React.Fragment, null,
          h('div', { className: 'dsh-okb-page-card' },
            h('label', { className: 'dsh-okb-page-field' },
              h('span', { className: 'dsh-okb-page-field-label' }, t('modelSelectLabel')),
              h('select', {
                className: 'dsh-okb-page-select',
                value: selectedValue,
                disabled: pending,
                'aria-label': t('modelSelectLabel'),
                onChange: (event) => { void chooseModel(event.target.value) },
              },
              h('option', { value: '' }, t('inheritOption')),
              ...groups.map(provider => h('optgroup', {
                key: provider.id,
                label: String(provider.name || provider.id),
              }, ...provider.models.map(model => h('option', {
                key: `${provider.id}/${model.id}`,
                value: modelValue({ provider: provider.id, model: model.id }),
              }, model.name === model.id ? model.id : `${model.name} (${model.id})`))))),
              h('span', { className: 'dsh-okb-page-note' }, t('modelHint'))),
            groups.length === 0
              ? h('div', { className: 'dsh-okb-page-status', role: 'status' }, t('modelNoModels'))
              : null,
            h('div', { className: 'dsh-okb-page-status', role: 'status', 'aria-live': 'polite' }, currentLabel)),
          data.warning ? h('div', { className: 'dsh-okb-page-warning', role: 'status' }, String(data.warning)) : null,
          notice !== '' ? h('div', { className: 'dsh-okb-page-status', role: 'status', 'aria-live': 'polite' }, notice) : null,
          pending ? h('div', { className: 'dsh-okb-page-status', role: 'status' }, t('modelSaving')) : null,
          h('div', { className: 'dsh-okb-page-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-okb-page-button',
              disabled: pending,
              onClick: () => setReloadTick(value => value + 1),
            }, t('retry'))))
      }

      return h('div', { className: 'dsh-okb-page' },
        h('h1', { className: 'dsh-okb-page-title' }, t('modelTitle')),
        h('p', { className: 'dsh-okb-page-note' }, t('modelIntro')),
        h('p', { className: 'dsh-okb-page-note' }, t('modelScopeNote')),
        content)
    }

    /* ---------------------------------------------------------------------- */
    /* Tool result cards                                                       */
    /* ---------------------------------------------------------------------- */

    /** @param {any} block - tool call block from the slot. @param {string} key - argument name. @returns {string} */
    function rawArgument(block, key) {
      let raw = ''
      if (block && block.phase === 'start' && typeof block.argsRaw === 'string') raw = block.argsRaw
      else if (block && block.call && typeof block.call.argsRaw === 'string') raw = block.call.argsRaw
      if (raw === '') return ''
      try {
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed[key] === 'string' ? parsed[key] : ''
      } catch {
        return ''
      }
    }

    /** @param {any} block @returns {any | null} the compact Host presentation metadata. */
    function kbMeta(block) {
      const meta = block && block.meta
      if (meta && typeof meta === 'object' && meta.kb && typeof meta.kb === 'object') return meta.kb
      return null
    }

    /** @param {any} block @returns {string} flattened result text, bounded for a fallback preview. */
    function resultText(block) {
      const parts = []
      for (const item of Array.isArray(block && block.content) ? block.content : []) {
        if (item && item.type === 'text' && typeof item.text === 'string') parts.push(item.text)
      }
      if (parts.length === 0 && block && block.error) {
        parts.push(String(block.error.reason || block.error.code || block.error.name || ''))
      }
      const text = parts.join('\n')
      return text.length > 900 ? `${text.slice(0, 900)} …` : text
    }

    /** @param {any} block @param {any} t @returns {string} */
    function errorMessage(block, t) {
      const text = resultText(block)
      if (text !== '') return text.length > 500 ? `${text.slice(0, 500)} …` : text
      return t('unknownError')
    }

    /** @param {any} props @returns {any} shared card shell. */
    function KbCard(props) {
      const { t, tone, title, tag, children } = props
      return h('div', { className: 'dsh-okb-card', 'data-tone': tone },
        h('div', { className: 'dsh-okb-cardhead' },
          h('span', { className: 'dsh-okb-cardicon' }, h(BookGlyph, { size: 15 })),
          h('span', { className: 'dsh-okb-cardtitle' }, title),
          tag ? h('span', { className: 'dsh-okb-cardtag' }, tag) : null),
        children)
    }

    /**
     * Dedicated card for `kb_search`. Unsettled calls show progress; a settled
     * call reads only its compact Host metadata and never re-runs the search.
     * @param {any} props - tool.call.toolview props.
     * @returns {any}
     */
    function KbSearchView(props) {
      const { t, phase, block } = props
      const query = rawArgument(block, 'query')
      if (phase !== 'result') {
        return h(KbCard, { t, tone: 'muted', title: query === '' ? t('preparingSearch') : fmt(t, 'searchingIn', { query }) },
          h('div', { className: 'dsh-okb-msg' }, t('preparingSearch')))
      }
      if (block && block.isError) {
        return h(KbCard, { t, tone: 'bad', title: t('badgeError') },
          h('div', { className: 'dsh-okb-msg' }, fmt(t, 'errorText', { message: errorMessage(block, t) })))
      }
      const kb = kbMeta(block)
      if (kb === null) {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDocument') },
          h('div', { className: 'dsh-okb-msg' }, `${t('rawPreview')}: ${resultText(block)}`))
      }
      const shownQuery = typeof kb.query === 'string' && kb.query !== '' ? kb.query : query
      if (kb.status === 'ok') {
        const hits = Array.isArray(kb.hits) ? kb.hits : []
        const sources = Array.isArray(kb.sources) ? kb.sources.join(', ') : ''
        return h(KbCard, { t, tone: 'good', title: t('badgeFoundKb'), tag: sources },
          h('div', { className: 'dsh-okb-query' }, fmt(t, 'queryLabel', { query: shownQuery })),
          h('div', { className: 'dsh-okb-count' }, fmt(t, 'hitsCount', { count: String(hits.length) })),
          h('ol', { className: 'dsh-okb-hits' }, hits.map((hit, index) => h('li', {
            key: `${String(index)}:${String(hit.path)}`, className: 'dsh-okb-hit',
          },
          h('div', { className: 'dsh-okb-hittitle' }, String(hit.title)),
          h('div', { className: 'dsh-okb-hitmeta' }, `${String(hit.source)} · ${String(hit.path)}`),
          hit.snippet ? h('div', { className: 'dsh-okb-snippet' }, String(hit.snippet)) : null))))
      }
      if (kb.status === 'empty') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeEmpty') },
          h('div', { className: 'dsh-okb-query' }, fmt(t, 'queryLabel', { query: shownQuery })),
          h('div', { className: 'dsh-okb-msg' }, t('emptyHint')))
      }
      if (kb.status === 'disabled') {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDisabled') },
          h('div', { className: 'dsh-okb-msg' }, t('disabledHint')))
      }
      if (kb.status === 'invalid-query') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeInvalidQuery') },
          h('div', { className: 'dsh-okb-msg' }, t('invalidQueryHint')))
      }
      return h(KbCard, { t, tone: 'bad', title: t('badgeUnavailable') },
        h('div', { className: 'dsh-okb-msg' }, String(kb.message || t('unknownError'))))
    }

    /**
     * Dedicated card for `kb_read`.
     * @param {any} props - tool.call.toolview props.
     * @returns {any}
     */
    function KbReadView(props) {
      const { t, phase, block } = props
      const requested = rawArgument(block, 'path')
      if (phase !== 'result') {
        return h(KbCard, { t, tone: 'muted', title: requested === '' ? t('readingNote') : fmt(t, 'readingPath', { path: requested }) },
          h('div', { className: 'dsh-okb-msg' }, t('readingNote')))
      }
      if (block && block.isError) {
        return h(KbCard, { t, tone: 'bad', title: t('badgeError') },
          h('div', { className: 'dsh-okb-msg' }, fmt(t, 'errorText', { message: errorMessage(block, t) })))
      }
      const kb = kbMeta(block)
      if (kb === null) {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDocument') },
          h('div', { className: 'dsh-okb-msg' }, `${t('rawPreview')}: ${resultText(block)}`))
      }
      if (kb.status === 'ok') {
        return h(KbCard, { t, tone: 'good', title: t('badgeFromKb'), tag: String(kb.source || '') },
          h('div', { className: 'dsh-okb-notetitle' }, `«${String(kb.title || '')}»`),
          h('div', { className: 'dsh-okb-hitmeta' }, String(kb.path || '')),
          h('div', { className: 'dsh-okb-count' }, fmt(t, 'readWindow', {
            from: String(kb.from ?? 0), to: String(kb.to ?? 0), total: String(kb.totalLines ?? 0),
          })))
      }
      if (kb.status === 'disabled') {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDisabled') },
          h('div', { className: 'dsh-okb-msg' }, t('disabledHint')))
      }
      if (kb.status === 'not-selected') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeNotSelected'), tag: String(kb.source || '') },
          h('div', { className: 'dsh-okb-msg' }, t('notSelectedDetail')))
      }
      if (kb.status === 'not-found') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeNoteMissing') },
          h('div', { className: 'dsh-okb-hitmeta' }, String(kb.path || requested || '')))
      }
      return h(KbCard, { t, tone: 'bad', title: t('badgeUnavailable') },
        h('div', { className: 'dsh-okb-msg' }, String(kb.message || t('unknownError'))))
    }

    /**
     * Dedicated card for `kb_ask`: the main Session sees the distilled answer
     * and verified citations returned by the KB subagent, never the raw notes.
     * @param {any} props - tool.call.toolview props.
     * @returns {any}
     */
    function KbAskView(props) {
      const { t, phase, block } = props
      const question = rawArgument(block, 'question')
      if (phase !== 'result') {
        return h(KbCard, { t, tone: 'muted', title: t('askPreparing') },
          question === '' ? null : h('div', { className: 'dsh-okb-query' }, fmt(t, 'queryLabel', { query: question })),
          h('div', { className: 'dsh-okb-msg' }, t('askPreparing')))
      }
      if (block && block.isError) {
        return h(KbCard, { t, tone: 'bad', title: t('badgeError') },
          h('div', { className: 'dsh-okb-msg' }, fmt(t, 'errorText', { message: errorMessage(block, t) })))
      }
      const kb = kbMeta(block)
      if (kb === null) {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDocument') },
          h('div', { className: 'dsh-okb-msg' }, `${t('rawPreview')}: ${resultText(block)}`))
      }
      const shownQuestion = typeof kb.question === 'string' && kb.question !== '' ? kb.question : question
      const sources = Array.isArray(kb.sources) ? kb.sources : []
      const citations = Array.isArray(kb.citations) ? kb.citations : []
      const warning = typeof kb.warning === 'string' && kb.warning !== ''
        ? h('div', { className: 'dsh-okb-warning' }, fmt(t, 'askWarning', { text: kb.warning })) : null
      const questionRow = shownQuestion === ''
        ? null : h('div', { className: 'dsh-okb-query' }, fmt(t, 'queryLabel', { query: shownQuestion }))
      if (kb.status === 'ok') {
        return h(KbCard, { t, tone: 'good', title: t('badgeAsk'), tag: sources.join(', ') },
          questionRow,
          h('div', { className: 'dsh-okb-answer' }, String(kb.answer || '')),
          citations.length > 0
            ? h(React.Fragment, null,
              h('div', { className: 'dsh-okb-count' }, fmt(t, 'askCitations', { count: String(citations.length) })),
              h('ol', { className: 'dsh-okb-hits' }, ...citations.map((citation, index) => h('li', {
                key: `${String(index)}:${String(citation.path)}:${String(citation.quote)}`,
                className: 'dsh-okb-hit',
              },
              h('div', { className: 'dsh-okb-hittitle' }, `«${String(citation.note || '')}»`),
              h('div', { className: 'dsh-okb-hitmeta' }, `${String(citation.source || '')} · ${String(citation.path || '')}`),
              h('div', { className: 'dsh-okb-snippet' }, String(citation.quote || '')))))
            )
            : h('div', { className: 'dsh-okb-msg' }, t('askNoCitations')),
          warning)
      }
      if (kb.status === 'empty') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeAskEmpty') },
          questionRow,
          h('div', { className: 'dsh-okb-answer' }, typeof kb.answer === 'string' && kb.answer !== '' ? String(kb.answer) : t('askEmptyFallback')),
          warning)
      }
      if (kb.status === 'disabled') {
        return h(KbCard, { t, tone: 'muted', title: t('badgeDisabled') },
          h('div', { className: 'dsh-okb-msg' }, t('disabledHint')))
      }
      if (kb.status === 'invalid-question') {
        return h(KbCard, { t, tone: 'warn', title: t('badgeInvalidQuestion') },
          h('div', { className: 'dsh-okb-msg' }, t('invalidQuestionHint')))
      }
      return h(KbCard, { t, tone: 'bad', title: t('badgeUnavailable') },
        h('div', { className: 'dsh-okb-msg' }, String(kb.message || t('unknownError'))),
        warning)
    }

    /* ---------------------------------------------------------------------- */
    /* Per-turn indicator                                                      */
    /* ---------------------------------------------------------------------- */

    /**
     * Walk one root tool call, including PTC sub-calls, and collect the
     * knowledge-base presentation records settled in it.
     * @param {any} block - a ToolCallBlock.
     * @param {any[]} out - accumulator of kb metadata objects.
     * @param {number} depth - recursion guard.
     */
    function collectKb(block, out, depth) {
      if (!block || typeof block !== 'object' || depth > 64) return
      if (block.kind === 'tool-result' && (block.name === 'kb_search' || block.name === 'kb_read' || block.name === 'kb_ask')) {
        const kb = kbMeta(block)
        if (kb !== null) out.push(kb)
        else {
          out.push({
            kind: block.name === 'kb_search' ? 'search' : block.name === 'kb_read' ? 'read' : 'ask',
            status: block.isError ? 'error' : 'unknown',
          })
        }
      }
      if (Array.isArray(block.subCalls)) {
        for (const sub of block.subCalls) collectKb(sub, out, depth + 1)
      }
    }

    /**
     * Derive a JSON signature for one turn. It only depends on the published
     * Chat snapshot, so the selector returns the same string for equal state.
     * @param {any} snapshot - Chat snapshot from useChat.
     * @param {number} turnNumber - Turn being rendered by the tail slot.
     * @returns {string}
     */
    function summarizeTurn(snapshot, turnNumber) {
      const empty = '{"state":"none"}'
      try {
        const keys = snapshot && snapshot.locations && typeof snapshot.locations.getTurn === 'function'
          ? snapshot.locations.getTurn(turnNumber) : undefined
        if (!Array.isArray(keys) || keys.length === 0) return empty
        const records = []
        for (const key of keys) {
          const node = snapshot.nodes.get(key)
          if (!node || node.kind !== 'tool-call') continue
          const root = node.data && node.data.root
          collectKb(root, records, 0)
        }
        if (records.length === 0) return empty
        let readOk = false
        let searchOk = false
        let askOk = false
        let askEmpty = false
        let emptyResult = false
        let off = false
        let failed = false
        const sources = []
        const titles = []
        const noteKeys = new Set()
        const addUnique = (target, value) => {
          if (typeof value === 'string' && value !== '' && !target.includes(value) && target.length < 6) target.push(value)
        }
        for (const record of records) {
          if (record.status === 'ok' && record.kind === 'read') {
            readOk = true
            addUnique(sources, record.source)
            addUnique(titles, record.title)
            noteKeys.add(typeof record.path === 'string' && record.path !== '' ? record.path : `read:${String(record.title ?? '')}`)
          } else if (record.status === 'ok' && record.kind === 'search') {
            const hits = Array.isArray(record.hits) ? record.hits : []
            if (hits.length === 0) {
              emptyResult = true
            } else {
              searchOk = true
              if (Array.isArray(record.sources)) for (const source of record.sources) addUnique(sources, source)
              for (const hit of hits) {
                addUnique(titles, hit.title)
                noteKeys.add(typeof hit.path === 'string' && hit.path !== '' ? hit.path : `search:${String(hit.title ?? '')}`)
              }
            }
          } else if (record.kind === 'ask') {
            if (record.status === 'ok') {
              askOk = true
              if (Array.isArray(record.sources)) for (const source of record.sources) addUnique(sources, source)
              const citations = Array.isArray(record.citations) ? record.citations : []
              for (const citation of citations) {
                addUnique(titles, citation.note)
                noteKeys.add(typeof citation.path === 'string' && citation.path !== ''
                  ? citation.path : `ask:${String(citation.note ?? '')}`)
              }
            } else if (record.status === 'empty') {
              askEmpty = true
            } else if (record.status === 'disabled') {
              off = true
            } else {
              failed = true
            }
          } else if (record.status === 'empty') {
            emptyResult = true
          } else if (record.status === 'disabled') {
            off = true
          } else {
            failed = true
          }
        }
        let state = 'none'
        if (readOk) state = 'used'
        else if (searchOk) state = 'found'
        else if (askOk) state = 'answered'
        else if (emptyResult || askEmpty) state = 'empty'
        else if (off) state = 'off'
        else if (failed) state = 'error'
        return JSON.stringify({ state, sources: sources.slice(0, 4), titles: titles.slice(0, 4), count: noteKeys.size })
      } catch {
        return empty
      }
    }

    /**
     * Compact badge before a completed turn's action row.
     * @param {any} props - turn-tail props: t, turn, useChat.
     * @returns {any}
     */
    function TurnKbBadge(props) {
      const { t, turn, useChat } = props
      const signature = useChat(snapshot => summarizeTurn(snapshot, turn.turn))
      const info = useMemo(() => {
        try {
          const parsed = JSON.parse(signature)
          if (parsed && typeof parsed === 'object') return parsed
        } catch {
          // fall through
        }
        return { state: 'none', sources: [], titles: [] }
      }, [signature])
      const state = typeof info.state === 'string' ? info.state : 'none'
      const sources = Array.isArray(info.sources) ? info.sources : []
      const titles = Array.isArray(info.titles) ? info.titles : []
      const noteCount = Number.isFinite(Number(info.count)) && Number(info.count) > 0 ? Number(info.count) : titles.length
      let label = t('turnNone')
      if (state === 'used') label = fmt(t, 'turnRead', { sources: sources.length > 0 ? sources.join(', ') : '—' })
      else if (state === 'found') label = fmt(t, 'turnFound', { sources: sources.length > 0 ? sources.join(', ') : '—' })
      else if (state === 'answered') label = fmt(t, 'turnAskFound', { sources: sources.length > 0 ? sources.join(', ') : '—' })
      else if (state === 'empty') label = t('turnEmpty')
      else if (state === 'off') label = t('turnOff')
      else if (state === 'error') label = t('turnError')
      return h(React.Fragment, null,
        h('div', { className: 'dsh-okb-turn', 'data-state': state },
          h('span', { className: 'dsh-okb-turn-dot', 'aria-hidden': 'true' }),
          h('span', null, label),
          titles.length > 0 && (state === 'used' || state === 'found' || state === 'answered')
            ? h('span', { className: 'dsh-okb-turn-titles' },
              fmt(t, 'turnTitles', {
                count: String(noteCount),
                titles: `«${titles.join('», «')}»${noteCount > titles.length ? '…' : ''}`,
              }))
            : null))
    }

    /* ---------------------------------------------------------------------- */
    /* Plugin registration                                                     */
    /* ---------------------------------------------------------------------- */

    const plugin = {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const registerDictionary = (locale, dictionary) => ctx.effect(() => {
          try {
            return ctx.locale.register(NS, locale, dictionary)
          } catch {
            return () => {}
          }
        }, `obsidian-kb: ${locale} dictionary`)
        registerDictionary('en', en)
        registerDictionary('ru', ru)
        registerDictionary('zh', zh)
        const t = ctx.locale.bind(NS)

        // One stylesheet per plugin activation instead of one <style> per badge.
        ctx.effect(() => {
          if (typeof document === 'undefined' || !document.head) return () => {}
          const style = document.createElement('style')
          style.setAttribute('data-dsh-obsidian-kb', '')
          style.textContent = STYLES
          document.head.appendChild(style)
          return () => style.remove()
        }, 'obsidian-kb: styles')

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'obsidian-kb.source',
          order: 32,
          locale: NS,
          label: () => t('sourceLabel'),
        }, SourcePicker))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: MODEL_PANEL_ID,
          locale: NS,
        }, ModelSettingsPage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: MODEL_PANEL_ID,
          order: 28,
          locale: NS,
          label: () => t('modelPanel'),
        }, BookGlyph))

        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview', key: 'kb_search', locale: NS,
        }, KbSearchView))
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview', key: 'kb_read', locale: NS,
        }, KbReadView))
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview', key: 'kb_ask', locale: NS,
        }, KbAskView))

        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'obsidian-kb.usage',
          order: 30,
          locale: NS,
        }, TurnKbBadge))
      },
    }

    return plugin
  },
})
