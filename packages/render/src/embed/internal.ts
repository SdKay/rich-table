// What the package that edits a table (@sdkxyx/rich-table-editor) uses of this one beyond drawing: it is versioned with
// that package and may change with it; a page that only shows tables wants the main entry.

// What a table hands to the one that replaces it after a write. The renderer takes from the same store, so this entry and
// the main one have to be built to share it.
export { saveForRebuild, savedFor, injectSaved, forgetRebuild } from '../rebuildHandoff';
export { commitDrawing } from '../commitDrawing';
export type { Swapping } from '../commitDrawing';
export { applyThemeClass } from '../renderThemeClass';
export type { ThemeableEl } from '../renderThemeClass';
