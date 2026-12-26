/** Reading, writing and exporting the .xlsx file a `rich-table` block takes its rows from. */
export { readXlsxAsModel, writeXlsxOps, isXlsxWritableOp, applyXlsxWritableOps, cellValueToString, colWidthToPx } from './xlsxSource';
export type { XlsxWritableOp } from './xlsxSource';
export { exportModelToXlsx, exportWorkbookToXlsx } from './xlsxExport';
export { loadXlsxTable, xlsxLoader } from './xlsxTable';
export type { XlsxTable } from './xlsxTable';
export { watchXlsxFile, XLSX_REFRESH_DELAY_MS } from './xlsxWatch';
export type { XlsxWatch, XlsxWatchHandlers } from './xlsxWatch';
export type { XlsxFiles, XlsxFileEvents } from './xlsxFiles';
