import type { RowDefV2, TableModelV2 } from './model';
import { numberValue } from './cellValue';

export type FormulaFunc = 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT';
const FUNC_NAMES: ReadonlySet<string> = new Set(['SUM', 'AVG', 'MIN', 'MAX', 'COUNT']);

export const FORMULA_ERROR_CODES = ['#REF!', '#CIRCULAR!', '#DIV/0!', '#VALUE!', '#NUM!'] as const;
export type FormulaErrorCode = typeof FORMULA_ERROR_CODES[number];

export type AstNode =
	| { kind: 'num'; value: number }
	| { kind: 'ref'; rowId: string; colId: string }
	| { kind: 'neg'; operand: AstNode }
	| { kind: 'binop'; op: '+' | '-' | '*' | '/'; left: AstNode; right: AstNode }
	| { kind: 'call'; name: FormulaFunc; startRowId: string; startColId: string; endRowId: string; endColId: string };

type Token =
	| { kind: 'num'; value: number }
	| { kind: 'ref'; rowId: string; colId: string }
	| { kind: 'range'; startRowId: string; startColId: string; endRowId: string; endColId: string }
	| { kind: 'func'; name: FormulaFunc }
	| { kind: 'op'; value: '+' | '-' | '*' | '/' }
	| { kind: 'lparen' }
	| { kind: 'rparen' };

const REF_RANGE_RE = /^(r_[0-9a-z]+\.c_[0-9a-z]+)(?::(r_[0-9a-z]+\.c_[0-9a-z]+))?/;
const NUM_RE  = /^\d+(\.\d+)?/;
const FUNC_RE = /^([A-Za-z]+)(?=\()/;

function tokenize(source: string): Token[] | null {
	let s = source.trim();
	if (s.startsWith('=')) s = s.slice(1);
	const tokens: Token[] = [];
	let i = 0;
	while (i < s.length) {
		const rest = s.slice(i);
		const ws = /^\s+/.exec(rest);
		if (ws) { i += ws[0].length; continue; }

		const funcMatch = FUNC_RE.exec(rest);
		if (funcMatch && funcMatch[1] && FUNC_NAMES.has(funcMatch[1].toUpperCase())) {
			tokens.push({ kind: 'func', name: funcMatch[1].toUpperCase() as FormulaFunc });
			i += funcMatch[0].length;
			continue;
		}

		const refMatch = REF_RANGE_RE.exec(rest);
		if (refMatch && refMatch[1]) {
			const [rowId, colId] = refMatch[1].split('.', 2) as [string, string];
			if (refMatch[2]) {
				const [endRowId, endColId] = refMatch[2].split('.', 2) as [string, string];
				tokens.push({ kind: 'range', startRowId: rowId, startColId: colId, endRowId, endColId });
			} else {
				tokens.push({ kind: 'ref', rowId, colId });
			}
			i += refMatch[0].length;
			continue;
		}

		const numMatch = NUM_RE.exec(rest);
		if (numMatch) {
			tokens.push({ kind: 'num', value: Number(numMatch[0]) });
			i += numMatch[0].length;
			continue;
		}

		const ch = rest[0];
		if (ch === '+' || ch === '-' || ch === '*' || ch === '/') { tokens.push({ kind: 'op', value: ch }); i++; continue; }
		if (ch === '(') { tokens.push({ kind: 'lparen' }); i++; continue; }
		if (ch === ')') { tokens.push({ kind: 'rparen' }); i++; continue; }
		return null; // unrecognized character
	}
	return tokens;
}

/**
 * Parses a formula source string (leading '=' optional — stripped if
 * present) into an AST, or null on syntax error. Grammar:
 *   expr   := term (('+'|'-') term)*
 *   term   := factor (('*'|'/') factor)*
 *   factor := '-' factor | num | ref | FUNC '(' range ')' | '(' expr ')'
 * A bare range (no enclosing function call) is a syntax error — ranges only
 * make sense as a function's argument.
 */
export function parseFormula(source: string): AstNode | null {
	const tokens = tokenize(source);
	if (!tokens || tokens.length === 0) return null;
	// The parser recurses once for each of these; no formula a person writes nests this far.
	if (tokens.filter(t => t.kind === 'lparen' || (t.kind === 'op' && t.value === '-')).length > 500) return null;
	let pos = 0;
	const peek = (): Token | undefined => tokens[pos];
	const next = (): Token | undefined => tokens[pos++];

	function parseExpr(): AstNode | null {
		let left = parseTerm();
		if (!left) return null;
		for (;;) {
			const t = peek();
			if (t?.kind === 'op' && (t.value === '+' || t.value === '-')) {
				next();
				const right = parseTerm();
				if (!right) return null;
				left = { kind: 'binop', op: t.value, left, right };
			} else break;
		}
		return left;
	}

	function parseTerm(): AstNode | null {
		let left = parseFactor();
		if (!left) return null;
		for (;;) {
			const t = peek();
			if (t?.kind === 'op' && (t.value === '*' || t.value === '/')) {
				next();
				const right = parseFactor();
				if (!right) return null;
				left = { kind: 'binop', op: t.value, left, right };
			} else break;
		}
		return left;
	}

	function parseFactor(): AstNode | null {
		const t = peek();
		if (!t) return null;
		if (t.kind === 'op' && t.value === '-') {
			next();
			const operand = parseFactor();
			return operand ? { kind: 'neg', operand } : null;
		}
		if (t.kind === 'num') { next(); return { kind: 'num', value: t.value }; }
		if (t.kind === 'ref') { next(); return { kind: 'ref', rowId: t.rowId, colId: t.colId }; }
		if (t.kind === 'func') {
			next();
			if (peek()?.kind !== 'lparen') return null;
			next();
			const rangeTok = peek();
			if (rangeTok?.kind !== 'range') return null;
			next();
			if (peek()?.kind !== 'rparen') return null;
			next();
			return {
				kind: 'call', name: t.name,
				startRowId: rangeTok.startRowId, startColId: rangeTok.startColId,
				endRowId: rangeTok.endRowId, endColId: rangeTok.endColId,
			};
		}
		if (t.kind === 'lparen') {
			next();
			const inner = parseExpr();
			if (!inner) return null;
			if (peek()?.kind !== 'rparen') return null;
			next();
			return inner;
		}
		return null;
	}

	const ast = parseExpr();
	if (!ast || pos !== tokens.length) return null; // leftover tokens = syntax error
	return ast;
}

// ── Evaluation ──────────────────────────────────────────────────────────────

type CellOutcome =
	| { kind: 'error'; code: FormulaErrorCode }
	| { kind: 'empty' }
	| { kind: 'text' }
	| { kind: 'number'; value: number };

type NumericOutcome =
	| { kind: 'number'; value: number }
	| { kind: 'error'; code: FormulaErrorCode };

/** Blank cell = 0 in arithmetic (matches Excel); non-numeric text is a real
 *  #VALUE! error there — unlike a range function's own skip-non-numeric
 *  convention below, a bare `=A1+1` can't silently drop A1 from the sum. */
function toNumeric(outcome: CellOutcome): NumericOutcome {
	switch (outcome.kind) {
		case 'number': return outcome;
		case 'empty':  return { kind: 'number', value: 0 };
		case 'text':   return { kind: 'error', code: '#VALUE!' };
		case 'error':  return outcome;
	}
}

/** A table's rows and columns by id, its formulas parsed once, and every cell already worked out. */
interface Sheet {
	model: TableModelV2;
	rows: Map<string, { row: RowDefV2; at: number }>;
	cols: Map<string, number>;
	asts: Map<string, AstNode | null>;
	memo: Map<string, CellOutcome>;
}

function openSheet(model: TableModelV2): Sheet {
	const rows: Sheet['rows'] = new Map();
	model.rows.forEach((row, at) => { if (!rows.has(row.id)) rows.set(row.id, { row, at }); });
	const cols: Sheet['cols'] = new Map();
	model.columns.forEach((col, at) => { if (!cols.has(col.id)) cols.set(col.id, at); });
	return { model, rows, cols, asts: new Map(), memo: new Map() };
}

function formulaAst(sheet: Sheet, key: string, source: string): AstNode | null {
	let ast = sheet.asts.get(key);
	if (ast === undefined) sheet.asts.set(key, ast = parseFormula(source));
	return ast;
}

/** The cells a formula reads, as far as the table has them. */
function readsOf(sheet: Sheet, ast: AstNode, out: [string, string][]): [string, string][] {
	switch (ast.kind) {
		case 'ref': out.push([ast.rowId, ast.colId]); break;
		case 'neg': readsOf(sheet, ast.operand, out); break;
		case 'binop': readsOf(sheet, ast.left, out); readsOf(sheet, ast.right, out); break;
		case 'call': {
			const rowIds = rangeIds(sheet.model.rows, sheet.rows.get(ast.startRowId)?.at, sheet.rows.get(ast.endRowId)?.at);
			const colIds = rangeIds(sheet.model.columns, sheet.cols.get(ast.startColId), sheet.cols.get(ast.endColId));
			for (const r of rowIds ?? []) for (const c of colIds ?? []) out.push([r, c]);
			break;
		}
	}
	return out;
}

/**
 * Works out a cell and, first, every formula cell it reads. The order is kept in a list here rather than on the call
 * stack: a running total is a chain as long as the table.
 */
function resolveCellOutcome(sheet: Sheet, rowId: string, colId: string, visiting: Set<string>): CellOutcome {
	const stack: { rowId: string; colId: string; expanded: boolean }[] = [{ rowId, colId, expanded: false }];
	while (stack.length) {
		const top = stack[stack.length - 1]!;
		const key = `${top.rowId}.${top.colId}`;
		if (sheet.memo.has(key)) { stack.pop(); continue; }
		const row = sheet.rows.get(top.rowId)?.row;
		if (!row || !sheet.cols.has(top.colId)) {
			sheet.memo.set(key, { kind: 'error', code: '#REF!' });
			stack.pop();
			continue;
		}
		const source = row.formulas?.[top.colId];
		if (!source) {
			const raw = (row.cells[top.colId] ?? '').trim();
			const n = raw === '' ? null : numberValue(raw);
			sheet.memo.set(key, raw === '' ? { kind: 'empty' } : n === null ? { kind: 'text' } : { kind: 'number', value: n });
			stack.pop();
			continue;
		}
		const ast = formulaAst(sheet, key, source);
		if (!ast) {
			sheet.memo.set(key, { kind: 'error', code: '#VALUE!' });
			stack.pop();
		} else if (!top.expanded) {
			top.expanded = true;
			visiting.add(key);
			// Last read first, so that cells are worked out in the order the formula names them.
			for (const [r, c] of readsOf(sheet, ast, []).reverse()) {
				const read = `${r}.${c}`;
				if (!sheet.memo.has(read) && !visiting.has(read)) stack.push({ rowId: r, colId: c, expanded: false });
			}
		} else {
			// What is still unanswered now was being worked out when this cell asked for it: a cycle.
			sheet.memo.set(key, evaluateAst(sheet, ast));
			visiting.delete(key);
			stack.pop();
		}
	}
	return sheet.memo.get(`${rowId}.${colId}`)!;
}

function rangeIds<T extends { id: string }>(list: T[], i1: number | undefined, i2: number | undefined): string[] | null {
	if (i1 === undefined || i2 === undefined) return null;
	const lo = Math.min(i1, i2), hi = Math.max(i1, i2);
	const ids: string[] = [];
	for (let i = lo; i <= hi; i++) { const x = list[i]; if (x) ids.push(x.id); }
	return ids;
}

function evaluateAst(sheet: Sheet, ast: AstNode): NumericOutcome {
	const read = (rowId: string, colId: string): CellOutcome => sheet.memo.get(`${rowId}.${colId}`) ?? { kind: 'error', code: '#CIRCULAR!' };
	switch (ast.kind) {
		case 'num':
			return { kind: 'number', value: ast.value };
		case 'neg': {
			const v = evaluateAst(sheet, ast.operand);
			return v.kind === 'error' ? v : { kind: 'number', value: -v.value };
		}
		case 'ref':
			return toNumeric(read(ast.rowId, ast.colId));
		case 'binop': {
			const l = evaluateAst(sheet, ast.left);
			if (l.kind === 'error') return l;
			const r = evaluateAst(sheet, ast.right);
			if (r.kind === 'error') return r;
			switch (ast.op) {
				case '+': return { kind: 'number', value: l.value + r.value };
				case '-': return { kind: 'number', value: l.value - r.value };
				case '*': return { kind: 'number', value: l.value * r.value };
				case '/': return r.value === 0
					? { kind: 'error', code: '#DIV/0!' }
					: { kind: 'number', value: l.value / r.value };
			}
			break;
		}
		case 'call': {
			const rowIds = rangeIds(sheet.model.rows, sheet.rows.get(ast.startRowId)?.at, sheet.rows.get(ast.endRowId)?.at);
			const colIds = rangeIds(sheet.model.columns, sheet.cols.get(ast.startColId), sheet.cols.get(ast.endColId));
			if (!rowIds || !colIds) return { kind: 'error', code: '#REF!' };
			const values: number[] = [];
			let nonEmptyCount = 0;
			for (const rId of rowIds) {
				for (const cId of colIds) {
					const outcome = read(rId, cId);
					if (outcome.kind === 'error') return outcome; // propagate, don't silently drop
					if (outcome.kind === 'number') { values.push(outcome.value); nonEmptyCount++; }
					else if (outcome.kind === 'text') { nonEmptyCount++; }
					// 'empty' contributes to neither values nor nonEmptyCount
				}
			}
			switch (ast.name) {
				case 'SUM':   return { kind: 'number', value: values.reduce((a, b) => a + b, 0) };
				case 'AVG':   return values.length === 0
					? { kind: 'error', code: '#VALUE!' }
					: { kind: 'number', value: values.reduce((a, b) => a + b, 0) / values.length };
				case 'MIN':   return values.length === 0 ? { kind: 'error', code: '#VALUE!' } : { kind: 'number', value: values.reduce((a, b) => Math.min(a, b)) };
				case 'MAX':   return values.length === 0 ? { kind: 'error', code: '#VALUE!' } : { kind: 'number', value: values.reduce((a, b) => Math.max(a, b)) };
				case 'COUNT': return { kind: 'number', value: nonEmptyCount };
			}
		}
	}
}

/** The text a number is cached as: rounded to 2 decimals, halves up, judged on the exact product so no step adds a
 *  rounding of its own; `#NUM!` where the result cannot be written. */
export function formatNumber(x: number): string {
	const v = x * 100;
	if (!Number.isFinite(v)) return '#NUM!';
	// For a double the distance to its floor is exact, so a half is detected without any rounding.
	const f = Math.floor(v);
	const y = (v - f >= 0.5 ? f + 1 : f) / 100;
	return Math.abs(y) >= 1e21 ? '#NUM!' : String(y);
}

/** Evaluates one formula cell's current value: a formatted number string, or
 *  one of the error codes. Returns '' if the cell has no formula. Each
 *  call starts a fresh visiting-set/memo pair — see recomputeFormulas for the
 *  table-wide entry point that actually gets called from the app. */
export function evaluateFormula(model: TableModelV2, rowId: string, colId: string): string {
	return formulaValue(openSheet(model), rowId, colId);
}

function formulaValue(sheet: Sheet, rowId: string, colId: string): string {
	if (!sheet.rows.get(rowId)?.row.formulas?.[colId] || !sheet.cols.has(colId)) return '';
	const result = toNumeric(resolveCellOutcome(sheet, rowId, colId, new Set()));
	return result.kind === 'error' ? result.code : formatNumber(result.value);
}

/**
 * Recomputes every formula cell in the model and writes the result into
 * `cells[colId]` — the single place the cache gets refreshed. Called from
 * two places: the end of `applyStructuralOpV2` (so every structural change
 * is reflected immediately, and what gets written to disk is always fresh)
 * and the end of `parseTable`/`parseWorkbook` (so a freshly loaded note is
 * never stale even if its YAML was hand-edited). No persistent dependency
 * graph — each cell's evaluation independently walks whatever it references,
 * sharing what has already been worked out
 * (see resolveCellOutcome).
 */
export function recomputeFormulas(model: TableModelV2): void {
	// Read before anything is written: a value is computed from the others as they are, never from a rounded copy.
	const sheet = openSheet(model);
	const results: [RowDefV2, string, string][] = [];
	for (const row of model.rows) {
		if (!row.formulas) continue;
		for (const colId of Object.keys(row.formulas)) results.push([row, colId, formulaValue(sheet, row.id, colId)]);
	}
	for (const [row, colId, value] of results) row.cells[colId] = value;
}
