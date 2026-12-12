import { describe, it, expect } from 'vitest';
import { blockLinesAfter, spliceBlock } from '../src/blockSplice';

describe('spliceBlock', () => {
	it('replaces what is between the fences and nothing else', () => {
		expect(spliceBlock('a\n```x\nold\nolder\n```\nb', 1, 4, 'new\nnewer\n')).toBe('a\n```x\nnew\nnewer\n```\nb');
	});

	it('writes each line at the opening fence indent, and leaves blank lines blank', () => {
		expect(spliceBlock('- i\n  ```x\n  old\n  ```\n', 1, 3, 'a\n\nb')).toBe('- i\n  ```x\n  a\n\n  b\n  ```\n');
	});

	it('uses the line ending of the opening fence', () => {
		expect(spliceBlock('```x\r\nold\r\n```\r\n', 0, 2, 'a\nb')).toBe('```x\r\na\r\nb\r\n```\r\n');
	});

	it('leaves an empty block between the fences when the body is empty', () => {
		expect(spliceBlock('```x\nold\n```', 0, 2, '')).toBe('```x\n```');
	});
});

/**
 * A writer with a write waiting says where the next one will find the block without asking the note, so the lines it
 * says have to be the ones the splice really leaves: the closing fence is where `blockLinesAfter` puts it.
 */
const note = (fenceIndent: string, eol: string, inner: string[]) =>
	['before', `${fenceIndent}\`\`\`rich-table${eol}`, ...inner.map(l => l + eol), `${fenceIndent}\`\`\`${eol}`, 'after'].join('\n');

/** The first line after the opening fence that is the closing fence, as the note now has it. */
const closingLineOf = (text: string, lineStart: number) => text.split('\n').findIndex((l, i) => i > lineStart && l.trim() === '```');

describe('blockLinesAfter', () => {
	const bodies = ['', '   \n', 'a', 'a\n', 'a\nb', 'a\n\nb\n\n\n', '\n\na', 'a: 1\nlist:\n  - x\n  - y\n', '---\nversion: 2\n---\n'];
	const layouts: Array<[string, string]> = [['', ''], ['', '\r'], ['  ', ''], ['\t', '\r']];

	it('puts the closing fence where the splice leaves it, for bodies of every shape, in a list and with CRLF', () => {
		for (const [indent, eol] of layouts) {
			for (const before of [[], ['old'], ['x', 'y', 'z'], ['', '']]) {
				for (const body of bodies) {
					const text = note(indent, eol, before);
					const start = 1;
					const end = closingLineOf(text, start);
					const out = spliceBlock(text, start, end, body);
					const predicted = blockLinesAfter({ lineStart: start, lineEnd: end }, body);
					expect(predicted.lineStart, 'the opening fence has not moved').toBe(start);
					expect(predicted.lineEnd, JSON.stringify({ indent, eol, before, body })).toBe(closingLineOf(out, start));
				}
			}
		}
	});
	it('says where the next write finds the block when two follow each other', () => {
		const text = note('', '', ['old']);
		const first = blockLinesAfter({ lineStart: 1, lineEnd: closingLineOf(text, 1) }, 'a\nb\nc');
		const afterFirst = spliceBlock(text, 1, closingLineOf(text, 1), 'a\nb\nc');
		expect(first.lineEnd).toBe(closingLineOf(afterFirst, 1));
		const afterSecond = spliceBlock(afterFirst, first.lineStart, first.lineEnd, 'z');
		expect(afterSecond.split('\n')).toEqual(['before', '```rich-table', 'z', '```', 'after']);
	});
});
