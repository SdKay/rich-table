import { describe, it, expect } from 'vitest';
import { planDrawing, type DrawPlan } from '../src/drawPlan';

/** What `render()` drew before the decision was a function: the body, then the guide, in that order. */
const BEFORE: Array<{ message: boolean; active: boolean; empty: boolean; noColumns: boolean; plan: DrawPlan }> = [
	{ message: false, active: false, empty: false, noColumns: false, plan: { body: 'none',    guide: 'none' } },
	{ message: false, active: false, empty: true,  noColumns: false, plan: { body: 'none',    guide: 'block' } },
	{ message: false, active: true,  empty: false, noColumns: false, plan: { body: 'table',   guide: 'none' } },
	{ message: false, active: true,  empty: false, noColumns: true,  plan: { body: 'table',   guide: 'sheet' } },
	{ message: false, active: true,  empty: true,  noColumns: false, plan: { body: 'none',    guide: 'block' } },
	{ message: false, active: true,  empty: true,  noColumns: true,  plan: { body: 'none',    guide: 'block' } },
	{ message: true,  active: false, empty: false, noColumns: false, plan: { body: 'message', guide: 'none' } },
	{ message: true,  active: false, empty: true,  noColumns: false, plan: { body: 'message', guide: 'block' } },
	{ message: true,  active: true,  empty: false, noColumns: false, plan: { body: 'message', guide: 'none' } },
	{ message: true,  active: true,  empty: false, noColumns: true,  plan: { body: 'message', guide: 'sheet' } },
	{ message: true,  active: true,  empty: true,  noColumns: false, plan: { body: 'message', guide: 'block' } },
	{ message: true,  active: true,  empty: true,  noColumns: true,  plan: { body: 'message', guide: 'block' } },
];

describe('planDrawing', () => {
	it.each(BEFORE)('message=$message active=$active empty=$empty noColumns=$noColumns', ({ plan, ...facts }) => {
		expect(planDrawing(facts)).toEqual(plan);
	});

	it('draws the guide for a whole empty block even when a table is active, and never the sheet guide beside it', () => {
		expect(planDrawing({ message: false, active: true, empty: true, noColumns: true })).toEqual({ body: 'none', guide: 'block' });
	});

	it('a source message replaces the table but not the guide', () => {
		const p = planDrawing({ message: true, active: true, empty: false, noColumns: true });
		expect(p.body).toBe('message');
		expect(p.guide).toBe('sheet');
	});
});
