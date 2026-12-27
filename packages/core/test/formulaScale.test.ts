import { describe, it, expect } from 'vitest';
import { recomputeFormulas, evaluateFormula } from '../src/formula';
import type { TableModelV2 } from '../src/model';

/** A column of amounts and a column that adds them up row by row. */
function runningTotal(rows: number): TableModelV2 {
	return {
		version: 2,
		columns: [{ id: 'c_a', name: 'A' }, { id: 'c_t', name: 'Total' }],
		rows: Array.from({ length: rows }, (_, i) => ({
			id: `r_${i}`,
			cells: { c_a: '1' },
			formulas: { c_t: i === 0 ? '=r_0.c_a' : `=r_${i - 1}.c_t+r_${i}.c_a` },
		})),
		merges: [], styles: [],
	};
}

describe('formulas in a large table', () => {
	it('computes a long running total quickly', () => {
		const model = runningTotal(3000);
		const started = performance.now();
		recomputeFormulas(model);
		expect(performance.now() - started).toBeLessThan(2000);
		expect(model.rows[2999]!.cells.c_t).toBe('3000');
	});

	it('computes a running total that is written from the bottom up', () => {
		const model = runningTotal(3000);
		model.rows.reverse();
		recomputeFormulas(model);
		expect(model.rows[0]!.cells.c_t).toBe('3000');
	});

	it('sums a growing range in every row', () => {
		const model = runningTotal(800);
		model.rows.forEach((row, i) => { row.formulas = { c_t: `=SUM(r_0.c_a:r_${i}.c_a)` }; });
		const started = performance.now();
		recomputeFormulas(model);
		expect(performance.now() - started).toBeLessThan(2000);
		expect(model.rows[799]!.cells.c_t).toBe('800');
	});

	it('still reports a cycle in every cell of it, and in what reads it', () => {
		const model = runningTotal(3);
		model.rows[0]!.formulas = { c_t: '=r_2.c_t' };
		model.rows.push({ id: 'r_x', cells: {}, formulas: { c_t: '=r_1.c_t+1' } });
		recomputeFormulas(model);
		expect(model.rows.map(r => r.cells.c_t)).toEqual(['#CIRCULAR!', '#CIRCULAR!', '#CIRCULAR!', '#CIRCULAR!']);
		expect(evaluateFormula(model, 'r_0', 'c_t')).toBe('#CIRCULAR!');
	});

	it('gives an error, not an exception, for brackets nested beyond reason', () => {
		const model = runningTotal(1);
		model.rows[0]!.formulas = { c_t: '=' + '('.repeat(20000) + '1' + ')'.repeat(20000) };
		expect(() => recomputeFormulas(model)).not.toThrow();
		expect(model.rows[0]!.cells.c_t).toBe('#VALUE!');
	});
});
