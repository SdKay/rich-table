// What the package that edits a table (@sdkxyx/rich-table-editor) uses of this one beyond drawing: it is versioned with
// that package and may change with it; a page that only shows tables wants the main entry.

// What a table hands to the one that replaces it after a write. The renderer takes from the same store, so this entry and
// the main one have to be built to share it.
export { saveForRebuild, savedFor, injectSaved, forgetRebuild } from '../rebuildHandoff';
export { commitDrawing } from '../commitDrawing';
export type { Swapping } from '../commitDrawing';
export { applyThemeClass } from '../renderThemeClass';
export type { ThemeableEl } from '../renderThemeClass';
// For the package that edits a table.
export { addBlockBanner } from '../blockBanner';
export { ChoiceRegistry } from '../choiceRegistry';
export type { ColumnKinds } from '../columnKind';
export type { CtrlColButtonId, CtrlColScenario } from '../ctrlColButtons';
export { pastedTable } from '../editorPaste';
export type { ClipboardPayload } from '../editorPaste';
export type { Host, Scope } from '../host';
export { gridSizeCaption, pick, t, tableVersionTooHighMsg } from '../i18n';
export { effectOf, effectOfWorkbook } from '../opEffect';
export type { OpEffect } from '../opEffect';
export { parseMarkdownPipeTable } from '../renderClipboard';
export type { PastedRange } from '../renderClipboard';
export { bindPanelDismiss, clampPanelToViewport } from '../renderPanel';
export { renderSheetTabBar, tabBarContainer } from '../renderSheetTabs';
export type { TableAction } from '../renderTypes';
export { renderTable } from '../renderer';
export { createScope } from '../scope';
export type { EndableScope } from '../scope';
export { tableEdits } from '../tableEdits';
export type { TableOp, TableOpType } from '../tableEdits';
export { displayTheme } from '../themes';
export type { Editing } from './mount';
export { rowsAreInTheNote } from '../sourceFields';
// For the package that reads a table's rows from a file.
export { fmt, sheetFallbackName } from '../i18n';
export { rowSpace } from '../rowSpace';
export { sourceFieldOf } from '../sourceFields';
// For the Obsidian plugin.
export { setListStartAnyNumber } from '../cellList';
export { CTRL_COL_BUTTONS_BY_SCENARIO, ctrlColButtonIcon } from '../ctrlColButtons';
export { markPlainPaste } from '../editorPaste';
export { COLOR_LABEL_KEY, COLOR_MARK, HIGHLIGHT_COLORS, highlightAt, toggleHighlight } from '../highlightText';
export type { HighlightColor, TextEdit } from '../highlightText';
export type { HostMenu, MenuItemSpec, NoteEditor, NoteEditorOptions } from '../host';
export { ctrlColButtonLabel, ctrlColScenarioLabel, queryErrorNote, setLanguageSource, taskFieldLabel } from '../i18n/index';
export { watchNoteScroll } from '../noteScroll';
export { settleRenderedTables } from '../renderAutofit';
export { applyEdit, clearCellPickOutside, pickedCell } from '../renderEditorMenu';
export type { CellPick } from '../renderEditorMenu';
export { measureZoomFactor } from '../renderGeometry';
export { belongsToRoot, ownCells } from '../renderOwnScope';
export type { SnapshotKind } from '../renderTypes';
export { markSpans, markableText } from '../searchHighlight';
export type { Marked } from '../searchHighlight';
export { DEFAULT_FILL, buildSequence, validateFill } from '../sequenceFill';
export type { FillKind, FillSpec } from '../sequenceFill';
export { shellStyled, whenStylesReady } from '../stylesReady';
export { BUILTIN_THEMES, resolveDefaultTheme } from '../themes/index';
