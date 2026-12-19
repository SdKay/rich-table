import { describe, it, expect } from 'vitest';
import { WriteQueue } from '../src/writeQueue';
import type { BlockLines, BlockNote, ReplaceResult } from '@sdkxyx/rich-table-core/internal';
import { spliceBlock } from '@sdkxyx/rich-table-core/internal';

/** A note held in memory, with the fence lines and a block that really changes size when it is written. */
class MemoryNote implements BlockNote {
	readonly path = 'n.md';
	lines: string[];
	calls: { at: BlockLines; text: string }[] = [];
	/** Held writes: resolved by the test, so a write is "in progress" while another is queued. */
	gate: (() => void)[] = [];
	holdWrites = false;
	failNext = false;
	gone = false;

	constructor(body: string[]) { this.lines = ['```rich-table', ...body, '```', 'after']; }
	where(): BlockLines | null {
		if (this.gone) return null;
		return { lineStart: 0, lineEnd: this.lines.indexOf('```', 1) };
	}
	async replace(at: BlockLines, text: string): Promise<ReplaceResult> {
		this.calls.push({ at, text });
		if (this.holdWrites) await new Promise<void>(r => this.gate.push(r));
		if (this.failNext) { this.failNext = false; throw new Error('could not write'); }
		this.lines = spliceBlock(this.lines.join('\n'), at.lineStart, at.lineEnd, text).split('\n');
		return 'written';
	}
	get body(): string[] { return this.lines.slice(1, this.lines.indexOf('```', 1)); }
}

const tick = () => new Promise<void>(r => setTimeout(r, 0));

describe('WriteQueue', () => {
	it('writes the block where the note says it is', async () => {
		const note = new MemoryNote(['a']);
		await new WriteQueue(note).write('x\ny');
		expect(note.body).toEqual(['x', 'y']);
		expect(note.lines.at(-1)).toBe('after');
	});

	it('puts a second write, queued while the first is still being saved, on the block as the first leaves it', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		const q = new WriteQueue(note);
		const first = q.write('one\ntwo\nthree');
		const second = q.write('four');
		await tick();
		note.gate.shift()!();
		await tick();
		note.gate.shift()!();
		await Promise.all([first, second]);
		expect(note.body).toEqual(['four']);
		expect(note.lines).toEqual(['```rich-table', 'four', '```', 'after']);
	});

	it('does not ask the note where the block is while an earlier write is waiting', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		let asked = 0;
		const where = note.where.bind(note);
		note.where = () => { asked++; return where(); };
		const q = new WriteQueue(note);
		const first = q.write('1\n2\n3');
		const second = q.write('z');
		const third = q.write('y');
		expect(asked, 'once, for the first only').toBe(1);
		for (let i = 0; i < 3; i++) { await tick(); note.gate.shift()?.(); }
		await Promise.all([first, second, third]);
		expect(note.body).toEqual(['y']);
	});

	it('asks the note again once every write has been saved, since the note may have changed in the meantime', async () => {
		const note = new MemoryNote(['a']);
		const q = new WriteQueue(note);
		await q.write('1\n2\n3');
		// The user edits the note by hand: the block is now shorter than the last write left it.
		note.lines = ['```rich-table', 'only', '```', 'after'];
		await q.write('new');
		expect(note.body).toEqual(['new']);
		expect(note.lines).toEqual(['```rich-table', 'new', '```', 'after']);
		expect(note.calls[1]!.at).toEqual({ lineStart: 0, lineEnd: 2 });
	});

	it('saves in the order the writes were made, one at a time', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		const q = new WriteQueue(note);
		const done: string[] = [];
		const a = q.write('A').then(() => done.push('A'));
		const b = q.write('B').then(() => done.push('B'));
		await tick();
		expect(note.calls.map(c => c.text), 'the second has not started').toEqual(['A']);
		note.gate.shift()!();
		await tick();
		expect(note.calls.map(c => c.text)).toEqual(['A', 'B']);
		note.gate.shift()!();
		await Promise.all([a, b]);
		expect(done).toEqual(['A', 'B']);
	});

	it('asks the note again after a write failed, since what was predicted on it does not hold', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		note.failNext = true;
		const q = new WriteQueue(note);
		const first = q.write('1\n2\n3\n4').catch(() => 'failed');
		const second = q.write('ok');
		await tick();
		note.gate.shift()!();
		await tick();
		note.gate.shift()!();
		expect(await first).toBe('failed');
		await second;
		expect(note.body, 'the second landed on the block as it is, not where the failed one would have left it').toEqual(['ok']);
		expect(note.calls[1]!.at).toEqual({ lineStart: 0, lineEnd: 2 });
	});

	it('a write that fails rejects to its caller, and the one after it still goes', async () => {
		const note = new MemoryNote(['a']);
		note.failNext = true;
		const q = new WriteQueue(note);
		await expect(q.write('x')).rejects.toThrow('could not write');
		await q.write('y');
		expect(note.body).toEqual(['y']);
	});

	it('does nothing, and does not throw, for a block that is no longer in the note', async () => {
		const note = new MemoryNote(['a']);
		note.gone = true;
		await new WriteQueue(note).write('x');
		expect(note.calls).toEqual([]);
	});

	it('does nothing when the block has gone by the time a queued write comes up', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		const q = new WriteQueue(note);
		const first = q.write('x\ny');
		const second = q.write('z');
		await tick();
		// The first is in the note's hands and fails; by the time the second comes up the block has left the note.
		note.failNext = true;
		note.gone = true;
		note.gate.shift()!();
		await first.catch(() => undefined);
		await tick();
		note.gate.shift()?.();
		await second;
		expect(note.calls.length, 'only the first reached the note').toBe(1);
	});

	it('runs a write of another kind after every write already waiting, and its failure does not stop the next', async () => {
		const note = new MemoryNote(['a']);
		note.holdWrites = true;
		const q = new WriteQueue(note);
		const order: string[] = [];
		const first = q.write('A').then(() => order.push('note'));
		const other = q.chain(async () => { order.push('file'); throw new Error('x'); }).catch(() => order.push('file failed'));
		const later = q.write('B').then(() => order.push('note again'));
		await tick();
		expect(order, 'the file write waits for the note write').toEqual([]);
		note.gate.shift()!();
		await tick();
		note.gate.shift()?.();
		await Promise.all([first, other, later]);
		expect(order).toEqual(['note', 'file', 'file failed', 'note again']);
	});
});
