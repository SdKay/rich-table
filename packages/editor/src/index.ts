/**
 * The entry a host that edits tables uses: a `BlockController` holds one block's table, draws it through
 * `@sdkxyx/rich-table-render` and writes each change back to the note the host names with a `BlockNote`.
 */
export { BlockController, getEmptyTemplate, getTemplateContent } from './blockController';
export type { BlockControllerDeps, BlockControllerOptions } from './blockController';
// Put into the new block's empty container before it is drawn, so the page does not jump after a write.
export { injectSaved, forgetRebuild } from '@sdkxyx/rich-table-render/internal';
export type { BlockSettings, Surface } from './blockSettings';
export { editable } from './editable';
export type { EditableOptions } from './editable';
