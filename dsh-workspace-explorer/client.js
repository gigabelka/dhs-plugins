/**
 * Workspace explorer — browser half.
 *
 * Adds a second compact button below DSH's right-sidebar opener (through the
 * header utilities seat, so the built-in opener stays untouched). The button
 * opens one dedicated right-sidebar page: the built-in workspace tree on the
 * left and a text editor on the right. Choosing a file in the tree reveals and
 * marks it through the tree's normal navigation parameters, then reads it from
 * the Host. Saving uses Ctrl+S or the toolbar button and writes through the
 * plugin's same-origin Host endpoints.
 *
 * @module @local/dsh-workspace-explorer/client
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-workspace-explorer',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'workspaceExplorer'
    const TAB_KIND = 'workspace-explorer'
    const TAB_ID = '@local/dsh-workspace-explorer/editor'
    const API_BASE = '/api/dsh-workspace-explorer'

    const en = {
      openTooltip: 'Open explorer and editor',
      typeLabel: 'Explorer and editor',
      explorerLabel: 'Workspace file tree',
      editorLabel: 'File editor',
      workspaceFallback: 'Workspace',
      noWorkspaceTitle: 'No workspace selected',
      noWorkspaceDescription: 'Open a session in a project with a working folder to browse its files here.',
      noFileTitle: 'Choose a file to edit',
      noFileDescription: 'Expand a folder in the tree on the left and select a file to open it in this editor.',
      noFileName: 'No file selected',
      loading: 'Loading file…',
      loadErrorTitle: 'Could not open the file',
      retry: 'Retry',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      unsaved: 'Unsaved changes',
      saveTitle: 'Save file (Ctrl+S)',
      reload: 'Reload from disk',
      reloadTitle: 'Reload file from disk',
      charsLines: '{chars} characters · {lines} lines',
      unsavedDot: 'Unsaved changes',
      dialogDirtyTitle: 'Unsaved changes',
      dirtySwitch: '“{name}” has unsaved changes. Save them before opening another file?',
      dirtyReload: '“{name}” has unsaved changes. Save them before reloading from disk?',
      saveAndOpen: 'Save and open',
      discardAndOpen: 'Discard and open',
      saveAndReload: 'Save and reload',
      discardAndReload: 'Discard and reload',
      conflictTitle: 'File changed on disk',
      conflictBody: '“{name}” changed in another program after it was opened. Overwrite it with your version or load the new version from disk?',
      overwrite: 'Overwrite with my version',
      loadFromDisk: 'Load from disk',
      cancel: 'Cancel',
      recovered: 'An unsaved version of this file was restored. Save it, or reload from disk to discard it.',
      saveFailed: 'Could not save: {message}',
      errNotFound: 'The file was not found. It may have been moved or deleted.',
      errOutside: 'This file is outside the selected workspace.',
      errTooLarge: 'The file exceeds this editor’s 2 MB limit.',
      errBinary: 'This is a binary file and cannot be opened in the text editor.',
      errNotUtf8: 'This is not a UTF-8 text file.',
      errPermission: 'Permission to access the file was denied.',
      errBusy: 'The file is busy in another program. Try again.',
      errConflict: 'The file changed on disk. Reload it or overwrite it with your version.',
      errNetwork: 'Could not reach the Host. Check that DSH is running.',
      errUnknown: 'The operation could not be completed.',
    }

    const ru = {
      openTooltip: 'Открыть проводник и редактор',
      typeLabel: 'Проводник и редактор',
      explorerLabel: 'Дерево файлов рабочего пространства',
      editorLabel: 'Редактор файла',
      workspaceFallback: 'Рабочее пространство',
      noWorkspaceTitle: 'Рабочее пространство не выбрано',
      noWorkspaceDescription: 'Откройте сессию в проекте с выбранной рабочей папкой — здесь появится дерево её файлов.',
      noFileTitle: 'Выберите файл для редактирования',
      noFileDescription: 'Разверните папку в дереве слева и нажмите на файл — он откроется в этом редакторе.',
      noFileName: 'Файл не выбран',
      loading: 'Загружаю файл…',
      loadErrorTitle: 'Не удалось открыть файл',
      retry: 'Повторить',
      save: 'Сохранить',
      saving: 'Сохранение…',
      saved: 'Сохранено',
      unsaved: 'Есть несохранённые изменения',
      saveTitle: 'Сохранить файл (Ctrl+S)',
      reload: 'Загрузить с диска',
      reloadTitle: 'Загрузить файл с диска заново',
      charsLines: 'Символов: {chars} · строк: {lines}',
      unsavedDot: 'Есть несохранённые изменения',
      dialogDirtyTitle: 'Несохранённые изменения',
      dirtySwitch: 'Файл «{name}» изменён. Сохранить правки перед открытием другого файла?',
      dirtyReload: 'Файл «{name}» изменён. Сохранить правки перед загрузкой версии с диска?',
      saveAndOpen: 'Сохранить и открыть',
      discardAndOpen: 'Не сохранять и открыть',
      saveAndReload: 'Сохранить и загрузить',
      discardAndReload: 'Не сохранять и загрузить',
      conflictTitle: 'Файл изменён на диске',
      conflictBody: 'Файл «{name}» изменился в другой программе после открытия. Перезаписать его вашей версией или загрузить новую версию с диска?',
      overwrite: 'Перезаписать моей версией',
      loadFromDisk: 'Загрузить с диска',
      cancel: 'Отмена',
      recovered: 'Восстановлена несохранённая версия файла. Сохраните её или загрузите файл с диска заново, чтобы отказаться от неё.',
      saveFailed: 'Не удалось сохранить: {message}',
      errNotFound: 'Файл не найден. Возможно, его переместили или удалили.',
      errOutside: 'Этот файл находится вне выбранного рабочего пространства.',
      errTooLarge: 'Файл превышает лимит редактора в 2 МБ.',
      errBinary: 'Это двоичный файл: текстовый редактор не может его открыть.',
      errNotUtf8: 'Это не текстовый файл UTF-8.',
      errPermission: 'Нет доступа к файлу.',
      errBusy: 'Файл занят другой программой. Попробуйте ещё раз.',
      errConflict: 'Файл изменился на диске. Загрузите новую версию или перезапишите его своей.',
      errNetwork: 'Не удалось связаться с DSH. Проверьте, что приложение запущено.',
      errUnknown: 'Не удалось выполнить операцию.',
    }

    const zh = {
      openTooltip: '打开资源管理器和编辑器',
      typeLabel: '资源管理器与编辑器',
      explorerLabel: '工作区文件树',
      editorLabel: '文件编辑器',
      workspaceFallback: '工作区',
      noWorkspaceTitle: '未选择工作区',
      noWorkspaceDescription: '请打开带有工作目录的项目会话，这里会显示它的文件树。',
      noFileTitle: '选择一个文件进行编辑',
      noFileDescription: '展开左侧的文件夹并点击文件，它将在编辑器中打开。',
      noFileName: '未选择文件',
      loading: '正在加载文件…',
      loadErrorTitle: '无法打开文件',
      retry: '重试',
      save: '保存',
      saving: '正在保存…',
      saved: '已保存',
      unsaved: '有未保存的更改',
      saveTitle: '保存文件 (Ctrl+S)',
      reload: '从磁盘重新加载',
      reloadTitle: '从磁盘重新加载文件',
      charsLines: '{chars} 个字符 · {lines} 行',
      unsavedDot: '有未保存的更改',
      dialogDirtyTitle: '未保存的更改',
      dirtySwitch: '“{name}”有未保存的更改。打开其他文件前要保存吗？',
      dirtyReload: '“{name}”有未保存的更改。从磁盘重新加载前要保存吗？',
      saveAndOpen: '保存并打开',
      discardAndOpen: '不保存并打开',
      saveAndReload: '保存并重新加载',
      discardAndReload: '不保存并重新加载',
      conflictTitle: '磁盘上的文件已更改',
      conflictBody: '打开后“{name}”在其他程序中发生了更改。要用你的版本覆盖，还是从磁盘加载新版本？',
      overwrite: '用我的版本覆盖',
      loadFromDisk: '从磁盘加载',
      cancel: '取消',
      recovered: '已恢复此文件未保存的版本。请保存它，或从磁盘重新加载以丢弃它。',
      saveFailed: '保存失败：{message}',
      errNotFound: '找不到文件。它可能已被移动或删除。',
      errOutside: '此文件位于所选工作区之外。',
      errTooLarge: '文件超过编辑器的 2 MB 限制。',
      errBinary: '这是二进制文件，文本编辑器无法打开。',
      errNotUtf8: '这不是 UTF-8 文本文件。',
      errPermission: '没有访问该文件的权限。',
      errBusy: '文件正被其他程序占用，请重试。',
      errConflict: '磁盘上的文件已更改。请重新加载或用你的版本覆盖。',
      errNetwork: '无法连接到 DSH。请确认应用正在运行。',
      errUnknown: '无法完成该操作。',
    }

    const CSS = `
.dsh-we-corner-button {
  position: absolute;
  top: 43px;
  right: 12px;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  -webkit-app-region: no-drag;
}
.dsh-we-corner-button:hover,
.dsh-we-corner-button:focus-visible {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  outline: none;
}
.dsh-we-corner-button:focus-visible {
  box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary);
}
.dsh-we-corner-button svg {
  display: block;
  width: 16px;
  height: 16px;
  flex: none;
}
.dsh-we-corner-tip {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 60;
  display: block;
  box-sizing: border-box;
  width: max-content;
  max-width: 280px;
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  text-align: left;
  white-space: nowrap;
  pointer-events: none;
  visibility: hidden;
  opacity: 0;
  transition: opacity 120ms ease 350ms, visibility 0s linear 470ms;
}
.dsh-we-corner-button:hover .dsh-we-corner-tip,
.dsh-we-corner-button:focus-visible .dsh-we-corner-tip {
  visibility: visible;
  opacity: 1;
  transition-delay: 350ms, 0s;
}

.dsh-we {
  position: relative;
  container-name: dsh-we;
  container-type: inline-size;
  display: flex;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}
.dsh-we *,
.dsh-we *::before,
.dsh-we *::after {
  box-sizing: border-box;
}
.dsh-we button,
.dsh-we textarea {
  font-family: inherit;
}
.dsh-we-explorer {
  display: flex;
  flex: none;
  flex-direction: column;
  width: clamp(170px, 35%, 265px);
  max-width: 48%;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
}
.dsh-we-pane-head {
  display: flex;
  flex: none;
  align-items: center;
  box-sizing: border-box;
  height: 38px;
  min-height: 38px;
  padding: 0 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-we-root-name {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-we-root-icon {
  display: inline-flex;
  flex: none;
  margin-right: 7px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-we-root-icon svg {
  display: block;
  width: 15px;
  height: 15px;
}
.dsh-we-tree {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.dsh-we-tree > * {
  min-width: 0;
  min-height: 0;
}
.dsh-we-explorer-empty {
  padding: 16px 14px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.55;
}
.dsh-we-explorer-empty strong {
  display: block;
  margin-bottom: 5px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 600;
}
.dsh-we-editor {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
}
.dsh-we-toolbar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  height: 38px;
  min-height: 38px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.dsh-we-docpath {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  line-height: 1.2;
}
.dsh-we-docname-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsh-we-docname {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-we-dot {
  display: inline-block;
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary);
}
.dsh-we-docrel {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-we-toolbar-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 3px;
}
.dsh-we-icon-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 27px;
  height: 27px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-we-icon-button svg {
  display: block;
  width: 15px;
  height: 15px;
}
.dsh-we-icon-button:hover:not(:disabled),
.dsh-we-icon-button:focus-visible:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  outline: none;
}
.dsh-we-icon-button:focus-visible:not(:disabled) {
  box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary);
}
.dsh-we-icon-button:disabled {
  cursor: default;
  opacity: 0.38;
}
.dsh-we-save {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 27px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-we-save svg {
  display: block;
  width: 14px;
  height: 14px;
}
.dsh-we-save:hover:not(:disabled),
.dsh-we-save:focus-visible:not(:disabled) {
  filter: brightness(1.08);
  outline: none;
}
.dsh-we-save:focus-visible:not(:disabled) {
  box-shadow: 0 0 0 2px var(--dsw-alias-bg-base), 0 0 0 4px var(--dsw-alias-brand-primary);
}
.dsh-we-save:disabled {
  cursor: default;
  opacity: 0.42;
}
.dsh-we-save-label {
  display: inline;
}
.dsh-we-errorbar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 1.45;
}
.dsh-we-errorbar-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.dsh-we-errorbar button {
  flex: none;
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  cursor: pointer;
}
.dsh-we-errorbar button:hover,
.dsh-we-errorbar button:focus-visible {
  background: var(--dsw-alias-bg-layer-2);
  outline: none;
}
.dsh-we-recoverybar {
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-we-editor-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.dsh-we-editor-body > textarea {
  display: block;
  flex: 1 1 auto;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 14px 16px 18px;
  border: 0;
  border-radius: 0;
  outline: none;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  caret-color: var(--dsw-alias-brand-primary);
  font-family: "Cascadia Code", "Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace;
  font-size: 13px;
  font-variant-ligatures: none;
  line-height: 1.58;
  tab-size: 2;
  white-space: pre;
  resize: none;
  overflow: auto;
}
.dsh-we-editor-body > textarea::selection {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
}
.dsh-we-editor-body > textarea:focus-visible {
  box-shadow: inset 2px 0 0 var(--dsw-alias-brand-primary);
}
.dsh-we-placeholder {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  padding: 24px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
}
.dsh-we-placeholder-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  margin-bottom: 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 11px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
}
.dsh-we-placeholder-icon svg {
  display: block;
  width: 22px;
  height: 22px;
}
.dsh-we-placeholder-icon[data-tone="error"] {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-we-placeholder-title {
  max-width: 320px;
  margin: 0 0 5px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-we-placeholder-text {
  max-width: 340px;
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.dsh-we-placeholder .dsh-we-action {
  margin-top: 14px;
}
.dsh-we-spinner {
  display: inline-block;
  width: 20px;
  height: 20px;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: dsh-we-spin 0.8s linear infinite;
}
@keyframes dsh-we-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-we-spinner { animation-duration: 1.8s; }
  .dsh-we-corner-tip { transition: none; }
}
.dsh-we-statusbar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: 28px;
  min-height: 28px;
  padding: 0 12px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
}
.dsh-we-status {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-we-status[data-state="dirty"] {
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-we-status[data-state="error"] {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-we-status[data-state="saved"] {
  color: var(--dsw-alias-state-success-primary);
}
.dsh-we-status-dot {
  display: inline-block;
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.dsh-we-counts {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.dsh-we-dialog-backdrop {
  position: absolute;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 86%, transparent);
}
.dsh-we-dialog {
  box-sizing: border-box;
  width: min(380px, 100%);
  max-height: 100%;
  overflow: auto;
  padding: 18px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}
.dsh-we-dialog-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-bottom: 10px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-warn-primary);
}
.dsh-we-dialog-icon svg {
  display: block;
  width: 18px;
  height: 18px;
}
.dsh-we-dialog-title {
  margin: 0 0 7px;
  color: var(--dsw-alias-label-primary);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
}
.dsh-we-dialog-text {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.dsh-we-dialog-error {
  margin: 10px 0 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 1.5;
}
.dsh-we-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
  margin-top: 16px;
}
.dsh-we-action {
  box-sizing: border-box;
  min-height: 30px;
  padding: 5px 11px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.35;
  cursor: pointer;
}
.dsh-we-action:hover:not(:disabled),
.dsh-we-action:focus-visible:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2);
  outline: none;
}
.dsh-we-action:focus-visible:not(:disabled) {
  box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary);
}
.dsh-we-action:disabled {
  cursor: default;
  opacity: 0.45;
}
.dsh-we-action-primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
}
.dsh-we-action-primary:hover:not(:disabled),
.dsh-we-action-primary:focus-visible:not(:disabled) {
  background: var(--dsw-alias-brand-primary);
  filter: brightness(1.08);
}
.dsh-we-action-danger {
  border-color: var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary);
}
.dsh-we-action-danger:hover:not(:disabled),
.dsh-we-action-danger:focus-visible:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2);
}
@container dsh-we (max-width: 520px) {
  .dsh-we-explorer {
    width: 43%;
    max-width: 205px;
  }
  .dsh-we-toolbar {
    padding-left: 10px;
  }
  .dsh-we-save-label {
    display: none;
  }
  .dsh-we-save {
    width: 27px;
    padding: 0;
  }
  .dsh-we-counts {
    display: none;
  }
  .dsh-we-editor-body > textarea {
    padding: 12px 12px 16px;
  }
}
`

    /** @param {unknown} error @returns {{code: string, message: string, status?: number}} */
    function normalizeFailure(error) {
      if (error !== null && typeof error === 'object') {
        const code = typeof error.code === 'string' ? error.code : 'UNKNOWN'
        const message = typeof error.message === 'string' ? error.message : ''
        return { code, message, status: typeof error.status === 'number' ? error.status : 0 }
      }
      return { code: 'UNKNOWN', message: String(error ?? ''), status: 0 }
    }

    class ExplorerRequestError extends Error {
      constructor(code, message, status = 0) {
        super(message)
        this.name = 'ExplorerRequestError'
        this.code = code
        this.status = status
      }
    }

    /** @param {any} t @param {{code?: string, message?: string}|undefined} failure @returns {string} */
    function errorText(t, failure) {
      const code = failure !== null && typeof failure === 'object' && typeof failure.code === 'string' ? failure.code : 'UNKNOWN'
      const known = {
        NOT_FOUND: 'errNotFound',
        OUTSIDE_WORKSPACE: 'errOutside',
        TOO_LARGE: 'errTooLarge',
        BINARY: 'errBinary',
        NOT_UTF8: 'errNotUtf8',
        PERMISSION_DENIED: 'errPermission',
        FILE_BUSY: 'errBusy',
        CONFLICT: 'errConflict',
        NETWORK: 'errNetwork',
      }
      const key = known[code]
      if (key !== undefined) return t(key)
      if (failure !== null && typeof failure === 'object' && typeof failure.message === 'string' && failure.message.length > 0) return failure.message
      return t('errUnknown')
    }

    /** @param {any} t @param {string} key @param {Record<string, string>} vars @returns {string} */
    function formatText(t, key, vars) {
      let text = String(t(key))
      for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(value)
      return text
    }

    /** @param {string|undefined} path @returns {string} */
    function baseName(path) {
      if (typeof path !== 'string' || path.length === 0) return ''
      const trimmed = path.replace(/[/\\]+$/, '')
      const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      return trimmed.slice(cut + 1) || path
    }

    /** @param {string|undefined} path @returns {string} */
    function comparablePath(path) {
      if (typeof path !== 'string' || path.length === 0) return ''
      const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
      return /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//') ? normalized.toLowerCase() : normalized
    }

    /** @param {string|undefined} left @param {string|undefined} right @returns {boolean} */
    function samePath(left, right) {
      return left === right || (typeof left === 'string' && typeof right === 'string' && comparablePath(left) === comparablePath(right))
    }

    const DRAFT_PREFIX = 'dsh.workspace-explorer.draft.v1:'

    /** @param {string} sessionId @param {string} path @returns {string} */
    function draftKey(sessionId, path) {
      return `${DRAFT_PREFIX}${sessionId}:${comparablePath(path)}`
    }

    /** @returns {Storage|undefined} the browser's local draft store, when available. */
    function draftStore() {
      try {
        return window.localStorage
      } catch {
        return undefined
      }
    }

    /** @param {string} sessionId @param {string} path @returns {any|undefined} */
    function readStoredDraft(sessionId, path) {
      try {
        const raw = draftStore()?.getItem(draftKey(sessionId, path))
        if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4_000_000) return undefined
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined
      } catch {
        return undefined
      }
    }

    /** @param {string} sessionId @param {string} path @param {any} draft @returns {void} */
    function writeStoredDraft(sessionId, path, draft) {
      try {
        draftStore()?.setItem(draftKey(sessionId, path), JSON.stringify(draft))
      } catch {
        // Storage can be full or disabled; the in-memory draft and normal save still work.
      }
    }

    /** @param {string} sessionId @param {string} path @returns {void} */
    function clearStoredDraft(sessionId, path) {
      try {
        draftStore()?.removeItem(draftKey(sessionId, path))
      } catch {
        // Storage can be disabled; there is no recovery copy to clear.
      }
    }

    /** @param {any} address @returns {string|undefined} */
    function filePathFromAddress(address) {
      try {
        const prefix = 'dsh-resource://file/session/'
        if (typeof address !== 'string' || !address.startsWith(prefix)) return undefined
        const rest = address.slice(prefix.length)
        const slash = rest.indexOf('/')
        if (slash <= 0 || slash === rest.length - 1) return undefined
        const parts = rest.slice(slash + 1).split('/')
        const path = parts.map(part => decodeURIComponent(part)).join('/')
        return path.length > 0 ? path : undefined
      } catch {
        return undefined
      }
    }

    /** @param {any} state @param {string} sessionId @returns {string|undefined} */
    function selectDirectory(state, sessionId) {
      if (state === null || typeof state !== 'object') return undefined
      const projected = state.projectionsBySession?.[sessionId]?.values?.workingDirectory
      if (typeof projected === 'string' && projected.length > 0) return projected
      const row = state.byId?.[sessionId]
      const headerProjected = row?.projectionValues?.workingDirectory
      if (typeof headerProjected === 'string' && headerProjected.length > 0) return headerProjected
      return typeof row?.cwd === 'string' && row.cwd.length > 0 ? row.cwd : undefined
    }

    /**
     * Send one JSON request to the plugin's local Host endpoints.
     * @param {string} route - '/read' or '/write'.
     * @param {unknown} body - JSON body.
     * @param {AbortSignal} [signal] - optional cancellation.
     * @returns {Promise<any>}
     */
    async function requestJson(route, body, signal) {
      let response
      try {
        response = await fetch(`${API_BASE}${route}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        })
      } catch (error) {
        if (error !== null && typeof error === 'object' && error.name === 'AbortError') throw error
        throw new ExplorerRequestError('NETWORK', 'Could not reach the Workspace explorer endpoint.')
      }
      let payload
      try {
        payload = await response.json()
      } catch {
        throw new ExplorerRequestError('BAD_RESPONSE', 'The Workspace explorer endpoint returned an unreadable response.', response.status)
      }
      if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
        throw new ExplorerRequestError(
          payload !== null && typeof payload === 'object' && typeof payload.code === 'string' ? payload.code : (response.status === 409 ? 'CONFLICT' : 'UNKNOWN'),
          payload !== null && typeof payload === 'object' && typeof payload.message === 'string' ? payload.message : 'Request failed.',
          response.status,
        )
      }
      return payload
    }

    function Styles() {
      return h('style', { 'data-dsh-workspace-explorer-style': '' }, CSS)
    }

    function ExplorerGlyph({ size = 16 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M1.9 4.35c0-.6.48-1.08 1.08-1.08h2.45l1.3 1.5h5.3c.6 0 1.08.48 1.08 1.08v.95' }),
        h('path', { d: 'M1.9 5.45v6.1c0 .6.48 1.08 1.08 1.08h4.3' }),
        h('path', { d: 'M9.55 13.05l.32-1.76 3.15-3.15 1.44 1.44-3.15 3.15-1.76.32z' }),
        h('path', { d: 'M12.25 8.95l1.44 1.44' }),
      )
    }

    function FolderGlyph({ size = 15 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M1.9 4.35c0-.6.48-1.08 1.08-1.08h2.45l1.3 1.5h5.3c.6 0 1.08.48 1.08 1.08v5.7c0 .6-.48 1.08-1.08 1.08H2.98c-.6 0-1.08-.48-1.08-1.08V4.35z' }),
      )
    }

    function ReloadGlyph() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M13.25 7.95a5.25 5.25 0 1 1-1.55-3.72' }),
        h('path', { d: 'M13.25 2.75v2.8h-2.8' }),
      )
    }

    function SaveGlyph({ size = 14 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M2.6 2.4h8.15l2.65 2.65v8.55H2.6V2.4z' }),
        h('path', { d: 'M5.1 2.4v3.75h5.15V2.4M5.2 13.6V9.05h5.6v4.55' }),
      )
    }

    function DocumentGlyph({ size = 22 }) {
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M6 2.8h7.1L18 7.7v13.5H6V2.8z' }),
        h('path', { d: 'M13 2.8v5h5M9 12h6M9 15.3h6M9 18.5h3.8' }),
      )
    }

    function WarningGlyph({ size = 18 }) {
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M12 3.4 21.2 19.4H2.8L12 3.4z' }),
        h('path', { d: 'M12 9.2v4.6M12 16.7v.2' }),
      )
    }

    /**
     * Build the compact header-utilities button. It is absolutely placed in the
     * title row directly below the unchanged built-in right-sidebar opener.
     * @param {any} ctx - Client context carrying sidebarRight.
     * @param {any} t - locale-bound translate.
     * @returns {(props: any) => any}
     */
    function createOpenButton(ctx, t) {
      return function WorkspaceExplorerOpenButton({ sessionId }) {
        const open = React.useCallback(() => {
          try {
            const controller = ctx.sidebarRight
            const existing = typeof sessionId === 'string' && typeof controller.tabsIn === 'function'
              ? controller.tabsIn(sessionId).find(tab => tab.kind === TAB_KIND)
              : undefined
            if (existing !== undefined) {
              // Focus the existing page instead of opening it again with empty
              // navigation parameters, which would discard its selected file.
              controller.focus(existing.id)
              if (!controller.isExpanded()) controller.toggleExpanded()
            } else {
              controller.openTab(TAB_KIND)
            }
          } catch (error) {
            console.error('Workspace explorer: could not open tab', error)
          }
        }, [sessionId])
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: 'dsh-we-corner-button',
            'aria-label': t('openTooltip'),
            'data-dsh-workspace-explorer-open': '',
            onClick: open,
          },
          h(ExplorerGlyph, { size: 16 }),
          h('span', { className: 'dsh-we-corner-tip', role: 'tooltip' }, t('openTooltip'))),
        )
      }
    }

    /**
     * The Explorer and editor tab body.
     * @param {any} props - right-sidebar tab body slot props.
     * @returns {any} the React tree.
     */
    function WorkspaceExplorerBody(props) {
      const { sessionId, useSessions, useTabInfo, renderFactorySlot, t } = props
      const tabInfo = useTabInfo()
      const params = tabInfo?.tab?.navigation?.params
      const targetPath = params !== null && typeof params === 'object' && typeof params.path === 'string' && params.path.length > 0 ? params.path : undefined
      const cwd = useSessions(state => selectDirectory(state, sessionId))
      const workspaceName = baseName(cwd) || t('workspaceFallback')

      const [doc, setDoc] = React.useState(null)
      const [loadState, setLoadState] = React.useState({ status: 'idle', path: undefined })
      const [saveState, setSaveState] = React.useState({ status: 'idle', path: undefined })
      const [reloadToken, setReloadToken] = React.useState(0)
      const [dialog, setDialog] = React.useState(null)
      const docRef = React.useRef(null)
      const sessionToken = React.useRef(0)
      const saveInFlight = React.useRef(false)
      const pendingSelection = React.useRef(null)
      const textareaRef = React.useRef(null)
      const dialogRef = React.useRef(null)
      const dialogReturnFocus = React.useRef(null)
      const openDialog = React.useCallback((next) => {
        dialogReturnFocus.current = document.activeElement
        setDialog(next)
      }, [])

      docRef.current = doc

      const activeDoc = doc !== null && samePath(doc.path, targetPath) ? doc : null
      const loadForTarget = samePath(loadState.path, targetPath)
        ? loadState
        : { status: targetPath === undefined ? 'idle' : 'loading', path: targetPath }
      const saveForTarget = samePath(saveState.path, targetPath) ? saveState : { status: 'idle', path: targetPath }
      const dirty = activeDoc !== null && activeDoc.draft !== activeDoc.text
      const saving = saveInFlight.current === true || saveForTarget.status === 'saving'

      // Load the selected file. Navigation is the single source of the active path,
      // so the built-in tree also highlights the selected file and reveals its ancestors.
      React.useEffect(() => {
        const token = ++sessionToken.current
        saveInFlight.current = false
        setDialog(null)
        setSaveState({ status: 'idle', path: targetPath })
        pendingSelection.current = null
        if (targetPath === undefined) {
          setDoc(null)
          setLoadState({ status: 'idle', path: undefined })
          return undefined
        }
        const controller = new AbortController()
        setLoadState({ status: 'loading', path: targetPath })
        requestJson('/read', { sessionId, filePath: targetPath }, controller.signal).then((result) => {
          if (token !== sessionToken.current) return
          const stored = readStoredDraft(sessionId, result.path)
          let draft = result.text
          let recovered = false
          if (stored !== undefined && typeof stored.draft === 'string' && stored.draft.length <= 3_000_000 && stored.draft !== result.text) {
            draft = stored.draft
            recovered = true
          } else if (stored !== undefined) {
            clearStoredDraft(sessionId, result.path)
          }
          setDoc({
            ...result,
            draft,
            recovered,
            // A recovered draft remembers the disk version it was based on, so
            // an external edit made while the tab was closed still conflicts.
            version: recovered && typeof stored.baseVersion === 'string' ? stored.baseVersion : result.version,
          })
          setLoadState({ status: 'ready', path: targetPath })
        }).catch((error) => {
          if (token !== sessionToken.current) return
          if (error !== null && typeof error === 'object' && error.name === 'AbortError') return
          setDoc(null)
          setLoadState({ status: 'error', path: targetPath, ...normalizeFailure(error) })
        })
        return () => { controller.abort() }
      }, [targetPath, sessionId, reloadToken])

      // Confirmation dialogs keep keyboard focus inside, close on Escape and
      // return focus to the control that opened them.
      React.useEffect(() => {
        if (dialog === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            if (saveInFlight.current) return
            event.preventDefault()
            event.stopPropagation()
            setDialog(null)
            return
          }
          if (event.key !== 'Tab') return
          const root = dialogRef.current
          if (root === null) return
          const buttons = [...root.querySelectorAll('button:not(:disabled)')]
          if (buttons.length === 0) return
          const first = buttons[0]
          const last = buttons[buttons.length - 1]
          const active = document.activeElement
          if (event.shiftKey && (active === first || !root.contains(active))) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (active === last || !root.contains(active))) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          const returnTo = dialogReturnFocus.current
          dialogReturnFocus.current = null
          const active = document.activeElement
          const focusWasInDialog = active === null || active === document.body
            || (typeof active?.closest === 'function' && active.closest('[data-dsh-workspace-explorer-dialog]') !== null)
          if (returnTo !== null && typeof returnTo.focus === 'function' && returnTo.isConnected
            && focusWasInDialog) {
            returnTo.focus()
          }
        }
      }, [dialog])

      // Warn the browser before a reload or close while the draft is dirty.
      React.useEffect(() => {
        if (!dirty) return undefined
        const onBeforeUnload = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return () => { window.removeEventListener('beforeunload', onBeforeUnload) }
      }, [dirty])

      // Keep a crash/reload recovery copy of the draft. It is removed only by a
      // successful save or an explicit reload/discard, never on clean unmount.
      React.useEffect(() => {
        if (activeDoc === null) return
        if (dirty) {
          writeStoredDraft(sessionId, activeDoc.path, {
            draft: activeDoc.draft,
            baseVersion: activeDoc.version,
            relativePath: activeDoc.relativePath,
            path: activeDoc.path,
          })
        } else {
          clearStoredDraft(sessionId, activeDoc.path)
        }
      }, [dirty, activeDoc?.draft, activeDoc?.path, sessionId])

      // Restore the caret after inserting an indentation pair for Tab.
      const draftValue = activeDoc?.draft
      React.useLayoutEffect(() => {
        const pending = pendingSelection.current
        const area = textareaRef.current
        if (pending === null || area === null || activeDoc === null || !samePath(pending.path, activeDoc.path)) return
        pendingSelection.current = null
        area.setSelectionRange(pending.start, pending.end)
      }, [draftValue, activeDoc?.path])

      const navigateTo = React.useCallback((nextPath) => {
        if (samePath(nextPath, targetPath)) return
        try {
          tabInfo.tab.actions.openTab(TAB_KIND, { params: { path: nextPath } })
        } catch (error) {
          console.error('Workspace explorer: could not select file', error)
        }
      }, [tabInfo.tab.actions, targetPath])

      const reloadFromDisk = React.useCallback(() => {
        if (targetPath === undefined) return
        clearStoredDraft(sessionId, targetPath)
        setDialog(null)
        setLoadState({ status: 'loading', path: targetPath })
        setReloadToken(value => value + 1)
      }, [targetPath, sessionId])

      const saveCurrent = async (options = {}) => {
        const current = docRef.current
        if (current === null || !samePath(current.path, targetPath) || saveInFlight.current) return false
        // The Save button becomes disabled while the request is in flight, which
        // drops focus to <body>. Remember the opener now so a conflict dialog can
        // return focus to it after the user cancels.
        const opener = document.activeElement
        if (opener !== null && opener !== document.body) dialogReturnFocus.current = opener
        const token = sessionToken.current
        const snapshot = {
          path: current.path,
          draft: current.draft,
          version: current.version,
          eol: current.eol,
          bom: current.bom,
        }
        const wireText = snapshot.eol === '\r\n' ? snapshot.draft.replace(/\n/g, '\r\n') : snapshot.draft
        saveInFlight.current = true
        setSaveState({ status: 'saving', path: snapshot.path })
        try {
          const result = await requestJson('/write', {
            sessionId,
            filePath: snapshot.path,
            text: wireText,
            baseVersion: snapshot.version,
            bom: snapshot.bom === true,
            force: options.force === true,
          })
          if (token !== sessionToken.current) return false
          setDoc(previous => previous !== null && samePath(previous.path, snapshot.path)
            ? { ...previous, text: snapshot.draft, version: result.version, size: result.size, mtimeMs: result.mtimeMs, recovered: false }
            : previous)
          clearStoredDraft(sessionId, snapshot.path)
          saveInFlight.current = false
          setSaveState({ status: 'saved', path: snapshot.path })
          return true
        } catch (error) {
          if (token !== sessionToken.current) return false
          saveInFlight.current = false
          const failure = normalizeFailure(error)
          if (failure.code === 'CONFLICT') {
            setSaveState({ status: 'idle', path: snapshot.path })
            setDialog({ kind: 'conflict', path: snapshot.path })
          } else {
            setSaveState({ status: 'error', path: snapshot.path, ...failure })
          }
          return false
        }
      }

      const handleTreeOpen = React.useCallback((address) => {
        const nextPath = filePathFromAddress(address)
        if (nextPath === undefined) return
        if (samePath(nextPath, targetPath)) {
          if (!dirty && loadForTarget.status === 'error') reloadFromDisk()
          return
        }
        if (dirty) {
          openDialog({ kind: 'switch', path: nextPath })
          return
        }
        navigateTo(nextPath)
      }, [targetPath, dirty, loadForTarget.status, navigateTo, reloadFromDisk, openDialog])

      const onEditorChange = (event) => {
        const value = event.target.value
        setDoc(previous => previous !== null && samePath(previous.path, targetPath) ? { ...previous, draft: value } : previous)
        if (saveForTarget.status === 'saved' || saveForTarget.status === 'error') {
          setSaveState({ status: 'idle', path: targetPath })
        }
      }

      const onEditorKeyDown = (event) => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
          && (event.code === 'KeyS' || event.key.toLowerCase() === 's')) {
          event.preventDefault()
          if (dirty) void saveCurrent()
          return
        }
        if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          const area = event.currentTarget
          const current = docRef.current
          if (current === null || !samePath(current.path, targetPath)) return
          event.preventDefault()
          const start = area.selectionStart ?? current.draft.length
          const end = area.selectionEnd ?? start
          const next = `${current.draft.slice(0, start)}  ${current.draft.slice(end)}`
          pendingSelection.current = { path: current.path, start: start + 2, end: start + 2 }
          setDoc(previous => previous !== null && samePath(previous.path, current.path) ? { ...previous, draft: next } : previous)
          if (saveForTarget.status === 'saved' || saveForTarget.status === 'error') {
            setSaveState({ status: 'idle', path: current.path })
          }
        }
      }

      const pendingDialogPath = dialog !== null && typeof dialog.path === 'string' ? dialog.path : undefined
      const pendingName = baseName(activeDoc?.path ?? pendingDialogPath)
      const saveThen = async (proceed) => {
        if (saveInFlight.current) return
        const saved = await saveCurrent()
        if (saved) {
          setDialog(null)
          proceed()
        }
      }

      const explorer = cwd === undefined
        ? h('div', { className: 'dsh-we-explorer-empty' },
          h('strong', null, t('noWorkspaceTitle')),
          t('noWorkspaceDescription'),
        )
        : h('div', { className: 'dsh-we-tree' },
          renderFactorySlot('sidebar.files.navigator', { useTabInfo, page: true, onOpen: handleTreeOpen }),
        )

      const toolbarPath = activeDoc?.relativePath ?? ''
      const fileName = baseName(activeDoc?.path ?? targetPath) || baseName(activeDoc?.relativePath ?? '')
      const lines = activeDoc !== null ? activeDoc.draft.split('\n').length : 0
      const chars = activeDoc !== null ? activeDoc.draft.length : 0
      const statusState = saveForTarget.status === 'saving' ? 'saving'
        : saveForTarget.status === 'error' ? 'error'
          : dirty ? 'dirty'
            : activeDoc !== null ? 'saved' : 'idle'
      const statusLabel = statusState === 'saving' ? t('saving')
        : statusState === 'error' ? formatText(t, 'saveFailed', { message: errorText(t, saveForTarget) })
          : statusState === 'dirty' ? t('unsaved')
            : statusState === 'saved' ? t('saved') : ''

      let editorBody
      if (targetPath === undefined) {
        editorBody = h('div', { className: 'dsh-we-placeholder', 'data-dsh-workspace-explorer-empty': '' },
          h('span', { className: 'dsh-we-placeholder-icon' }, h(DocumentGlyph, { size: 22 })),
          h('p', { className: 'dsh-we-placeholder-title' }, t('noFileTitle')),
          h('p', { className: 'dsh-we-placeholder-text' }, t('noFileDescription')),
        )
      } else if (loadForTarget.status === 'error') {
        editorBody = h('div', { className: 'dsh-we-placeholder', role: 'alert' },
          h('span', { className: 'dsh-we-placeholder-icon', 'data-tone': 'error' }, h(WarningGlyph, { size: 22 })),
          h('p', { className: 'dsh-we-placeholder-title' }, t('loadErrorTitle')),
          h('p', { className: 'dsh-we-placeholder-text' }, errorText(t, loadForTarget)),
          h('button', { type: 'button', className: 'dsh-we-action', onClick: reloadFromDisk }, t('retry')),
        )
      } else if (activeDoc === null) {
        editorBody = h('div', { className: 'dsh-we-placeholder', role: 'status', 'aria-live': 'polite' },
          h('span', { className: 'dsh-we-spinner', 'aria-hidden': 'true' }),
          h('p', { className: 'dsh-we-placeholder-text', style: { marginTop: '12px' } }, t('loading')),
        )
      } else {
        editorBody = h(React.Fragment, null,
          activeDoc.recovered === true && h('div', { className: 'dsh-we-errorbar dsh-we-recoverybar', role: 'status' },
            h('span', { className: 'dsh-we-errorbar-text' }, t('recovered')),
          ),
          saveForTarget.status === 'error' && h('div', { className: 'dsh-we-errorbar', role: 'alert' },
            h('span', { className: 'dsh-we-errorbar-text' }, formatText(t, 'saveFailed', { message: errorText(t, saveForTarget) })),
            h('button', { type: 'button', onClick: () => { void saveCurrent() } }, t('retry')),
          ),
          h('textarea', {
            ref: textareaRef,
            className: 'dsh-we-textarea',
            value: activeDoc.draft,
            'aria-label': `${t('editorLabel')}: ${activeDoc.relativePath}`,
            autoCapitalize: 'off',
            autoCorrect: 'off',
            autoComplete: 'off',
            spellCheck: false,
            wrap: 'off',
            'data-dsh-workspace-explorer-editor': '',
            onChange: onEditorChange,
            onKeyDown: onEditorKeyDown,
          }),
        )
      }

      let dialogContent = null
      if (dialog !== null) {
        let title
        let bodyText
        let buttons
        if (dialog.kind === 'conflict') {
          title = t('conflictTitle')
          bodyText = formatText(t, 'conflictBody', { name: pendingName })
          buttons = [
            { label: t('cancel'), action: 'cancel', autoFocus: true },
            { label: t('loadFromDisk'), action: 'load' },
            { label: t('overwrite'), action: 'overwrite', tone: 'danger' },
          ]
        } else if (dialog.kind === 'switch') {
          title = t('dialogDirtyTitle')
          bodyText = formatText(t, 'dirtySwitch', { name: pendingName })
          buttons = [
            { label: t('cancel'), action: 'cancel' },
            { label: t('discardAndOpen'), action: 'discard' },
            { label: t('saveAndOpen'), action: 'save', primary: true, autoFocus: true },
          ]
        } else {
          title = t('dialogDirtyTitle')
          bodyText = formatText(t, 'dirtyReload', { name: pendingName })
          buttons = [
            { label: t('cancel'), action: 'cancel' },
            { label: t('discardAndReload'), action: 'discard' },
            { label: t('saveAndReload'), action: 'save', primary: true, autoFocus: true },
          ]
        }
        const onDialogButton = (action) => {
          if (saving) return
          if (action === 'cancel') {
            setDialog(null)
          } else if (action === 'overwrite') {
            setDialog(null)
            void saveCurrent({ force: true })
          } else if (action === 'load') {
            reloadFromDisk()
          } else if (action === 'discard') {
            if (dialog.kind === 'switch') {
              clearStoredDraft(sessionId, activeDoc?.path ?? dialog.path)
              setDialog(null)
              navigateTo(dialog.path)
            } else {
              reloadFromDisk()
            }
          } else if (action === 'save') {
            void saveThen(() => {
              if (dialog.kind === 'switch') navigateTo(dialog.path)
              else reloadFromDisk()
            })
          }
        }
        dialogContent = h('div', { className: 'dsh-we-dialog-backdrop', 'data-dsh-workspace-explorer-dialog': dialog.kind },
          h('div', {
            className: 'dsh-we-dialog',
            ref: dialogRef,
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': title,
          },
          h('span', { className: 'dsh-we-dialog-icon', 'aria-hidden': 'true' }, h(WarningGlyph, { size: 18 })),
          h('h2', { className: 'dsh-we-dialog-title' }, title),
          h('p', { className: 'dsh-we-dialog-text' }, bodyText),
          (dialog.kind !== 'conflict' && saveForTarget.status === 'error') && h('p', { className: 'dsh-we-dialog-error', role: 'alert' }, errorText(t, saveForTarget)),
          h('div', { className: 'dsh-we-dialog-actions' },
            buttons.map(button => h('button', {
              key: button.action,
              type: 'button',
              className: `dsh-we-action${button.primary === true ? ' dsh-we-action-primary' : ''}${button.tone === 'danger' ? ' dsh-we-action-danger' : ''}`,
              disabled: saving,
              autoFocus: button.autoFocus === true,
              onClick: () => { onDialogButton(button.action) },
            }, button.label)),
          ),
          ),
        )
      }

      return h('div', { className: 'dsh-we', 'data-dsh-workspace-explorer': '', role: 'region', 'aria-label': t('typeLabel') },
        h(Styles),
        h('aside', { className: 'dsh-we-explorer', 'aria-label': t('explorerLabel') },
          h('div', { className: 'dsh-we-pane-head' },
            h('span', { className: 'dsh-we-root-icon', 'aria-hidden': 'true' }, h(FolderGlyph, { size: 15 })),
            h('span', { className: 'dsh-we-root-name', title: cwd || undefined }, workspaceName),
          ),
          explorer,
        ),
        h('section', { className: 'dsh-we-editor', 'aria-label': t('editorLabel') },
          h('div', { className: 'dsh-we-toolbar' },
            h('div', { className: 'dsh-we-docpath' },
              h('div', { className: 'dsh-we-docname-row' },
                h('span', { className: 'dsh-we-docname', title: activeDoc?.path ?? targetPath ?? undefined }, fileName || t('noFileName')),
                dirty && h('span', { className: 'dsh-we-dot', title: t('unsavedDot'), 'aria-label': t('unsavedDot') }),
              ),
              toolbarPath.length > 0 && h('span', { className: 'dsh-we-docrel', title: toolbarPath }, toolbarPath),
            ),
            h('div', { className: 'dsh-we-toolbar-actions' },
              activeDoc !== null && h('button', {
                type: 'button',
                className: 'dsh-we-icon-button',
                'aria-label': t('reloadTitle'),
                title: t('reloadTitle'),
                disabled: saving,
                onClick: () => {
                  if (dirty) openDialog({ kind: 'reload' })
                  else reloadFromDisk()
                },
              }, h(ReloadGlyph)),
              h('button', {
                type: 'button',
                className: 'dsh-we-save',
                'aria-label': t('saveTitle'),
                title: t('saveTitle'),
                'aria-keyshortcuts': 'Control+S Meta+S',
                disabled: activeDoc === null || !dirty || saving,
                onClick: () => { void saveCurrent() },
              },
              h(SaveGlyph, { size: 14 }),
              h('span', { className: 'dsh-we-save-label' }, saving ? t('saving') : t('save'))),
            ),
          ),
          h('div', { className: 'dsh-we-editor-body' }, editorBody),
          h('div', { className: 'dsh-we-statusbar' },
            h('span', { className: 'dsh-we-status', 'data-state': statusState, role: 'status', 'aria-live': 'polite' },
              statusLabel.length > 0 && h('span', { className: 'dsh-we-status-dot', 'aria-hidden': 'true' }),
              h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, statusLabel),
            ),
            activeDoc !== null && h('span', { className: 'dsh-we-counts' }, formatText(t, 'charsLines', { chars: String(chars), lines: String(lines) })),
          ),
        ),
        dialogContent,
      )
    }

    const plugin = {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const registerDictionary = (locale, dictionary) => ctx.effect(() => {
          try {
            return ctx.locale.register(NS, locale, dictionary)
          } catch {
            return () => {}
          }
        }, `workspace-explorer: ${locale} dictionary`)
        registerDictionary('en', en)
        registerDictionary('ru', ru)
        registerDictionary('zh', zh)
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => t('typeLabel'),
        }), 'workspace-explorer: tab type')

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
        }, WorkspaceExplorerBody))

        // The utilities list is always part of the session title row. The button
        // itself is absolutely anchored under the built-in corner opener, so it
        // does not consume a utility slot or replace DSH's single-occupant seat.
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'workspace-explorer.open',
          order: 90,
          locale: NS,
          label: () => t('openTooltip'),
        }, createOpenButton(ctx, t)))
      },
    }

    return plugin
  },
})
