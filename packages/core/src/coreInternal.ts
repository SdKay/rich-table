// What the packages built on the format (@sdkxyx/rich-table-render and the editing layer) read of it: the table's types,
// how a table is parsed and written, how an operation is applied, how a style target is read, how cells compare. It is
// versioned with those packages and may change with them; a program that only reads and writes blocks wants the main entry.
export type {
	AggType, ChoiceOption, ChoiceType, ColumnDefV2, RowDefV2, SheetDefV2, StyleRuleV2, TableModelV2, ViewDefV2, WorkbookV3,
} from './model';
export type { BlockLines, BlockNote, ReplaceResult } from './blockNote';
export type { MergeRangeV2 } from './model';
export type { StructuralOpV2 } from './operations';
export type { WorkbookOpV2 } from './workbookOperations';
export type { ResolvedStyleV2, StyleTargetV2 } from './styleTarget';
export { compareSortNumbers, compareText, dateKey, parseCellDate, parseSortNumber, trimBlank } from './cellValue';
export { FORMULA_ERROR_CODES } from './formula';
export {
	MAX_INSERT_COUNT, STRUCTURAL_OP_TYPES, ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, applyStructuralOpV2, canFreezeCols, canFreezeRows,
	findMergeCoveringCell,
} from './operations';
export { WORKBOOK_OP_TYPES, applyWorkbookOp, isWorkbookOp } from './workbookOperations';
export { parseSource, parseTable, readBlock } from './parser';
export { displayLen, formatRow, serializeTable, serializeWorkbook } from './serializer';
export { genId } from './idGen';
export { blockLinesAfter, spliceBlock } from './blockSplice';
// The task extension: the fields a tasks column can show, how a task line and a query are read, and how a query runs.
export { DEFAULT_TASK_FIELDS, TASK_FIELDS, fieldById, fieldText } from './tasks/taskFields';
export { DEFAULT_STATUSES, parseTaskLine, splitTaskLine } from './tasks/taskParse';
export type { StatusDef } from './tasks/taskParse';
export { parseTaskQuery } from './tasks/taskQuery';
export type { QueryError } from './tasks/taskQuery';
export { runTaskQuery, toIso } from './tasks/taskRun';
export type { LocatedTask } from './tasks/taskRun';
export { matchesCell, matchesHeaderCell, parseStyleTarget, resolveHeaderStylesV2, resolveStylesV2 } from './styleTarget';
export { CURRENT_TABLE_VERSION } from './tableVersion';
export { hasYamlAdapter, setYamlAdapter } from './yamlAdapter';
export type { YamlAdapter } from './yamlAdapter';
