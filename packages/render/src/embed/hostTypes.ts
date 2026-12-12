/**
 * What a host that is not Obsidian implements to draw tables: the `Host` the renderer asks for menus, icons and Markdown,
 * and the `Scope` that ends what a drawing holds. Types only, so a program that merely names them loads no renderer.
 * `BlockNote` is what a host that also writes back gives; it belongs to the format and is the core package's.
 */
export type { Host, HostMenu, MenuItemSpec, NoteEditor, NoteEditorOptions, OpenTarget, Scope } from '../host';
export type { BlockLines, BlockNote, ReplaceResult } from '@sdkxyx/rich-table-core/internal';
