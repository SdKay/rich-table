// What the packages built on the format (@sdkxyx/rich-table-render and the editing layer) read of it: the table's types,
// how a table is parsed and written, how an operation is applied, how a style target is read, how cells compare. It is
// versioned with those packages and may change with them; a program that only reads and writes blocks wants the main entry.
export type {
	AggType, ChoiceOption, ChoiceType, ColumnDefV2, MergeRangeV2, RowDefV2, SheetDefV2, StyleRuleV2, TableModelV2, ViewDefV2, WorkbookV3,
} from './model';
export type { BlockLines, BlockNote, ReplaceResult } from './blockNote';
// The same functions the main entry gives, for the packages that write a table back: the one that checks an operation's ids
// before it changes anything, and the one that writes the table.
export { applyOp, isWorkbook, serialize } from './core';
export type { RichTableDoc, RichTableOp } from './core';
export type { StructuralOpV2 } from './operations';
export type { WorkbookOpV2 } from './workbookOperations';
export type { ResolvedStyleV2, StyleTargetV2 } from './styleTarget';
export { compareSortNumbers, compareText, dateKey, parseCellDate, parseSortNumber, trimBlank } from './cellValue';
export { FORMULA_ERROR_CODES } from './formula';
export {
	MAX_INSERT_COUNT, ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, canFreezeCols, canFreezeRows, findMergeCoveringCell,
} from './operations';
export { parseSource, readBlock } from './parser';
export { displayLen, formatRow } from './serializer';
export { matchesCell, matchesHeaderCell, parseStyleTarget, resolveHeaderStylesV2, resolveStylesV2 } from './styleTarget';
export { CURRENT_TABLE_VERSION } from './tableVersion';
export { hasYamlAdapter, setYamlAdapter } from './yamlAdapter';
export type { YamlAdapter } from './yamlAdapter';
// The fields a tasks column can show, which the format needs to name and align a new column of one.
export { DEFAULT_TASK_FIELDS, TASK_FIELDS, fieldById } from './tasks/taskFields';
export type { TaskField } from './tasks/taskFields';
// For the package that edits a table.
export { blockLinesAfter, spliceBlock } from './blockSplice';
export { genId } from './idGen';
export { applyStructuralOpV2 } from './operations';
export { parseTable } from './parser';
export { serializeTable, serializeWorkbook } from './serializer';
export { applyWorkbookOp, isWorkbookOp } from './workbookOperations';
