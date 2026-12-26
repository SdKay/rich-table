// What a host with tables of its own kinds (rows read from a file, from a query) plugs in. It is versioned with this
// package and may change with it.
export { NATIVE } from './blockSource';
export type { BlockSource, EntryHost, Loaded, Parsed, SourceHost, SourceKind } from './blockSource';
export type { EmptyEntry } from './emptyEntries';
// For the Obsidian plugin.
export { planMarkdownTableConversion } from './convertMarkdownTable';
export type { MarkdownTableConversionPlan } from './convertMarkdownTable';
