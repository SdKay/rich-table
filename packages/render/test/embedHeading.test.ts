import { describe, it, expect } from 'vitest';
import { headingParts } from '../src/embed/basicMarkdown';

describe('a heading line in the built-in markdown', () => {
	it('drops the closing hashes and the space around the text', () => {
		expect(headingParts('# Title')).toEqual([1, 'Title']);
		expect(headingParts('  ### A # B ###   ')).toEqual([3, 'A # B']);
		expect(headingParts('## C#')).toEqual([2, 'C#']);
		expect(headingParts('## ##')).toEqual([2, '']);
		expect(headingParts('#no space')).toBeNull();
		expect(headingParts('####### seven')).toBeNull();
	});

	it('reads a line with a long run of spaces at once', () => {
		const started = performance.now();
		expect(headingParts('# a' + ' '.repeat(100_000) + 'b')![1]).toHaveLength(100_002);
		expect(performance.now() - started).toBeLessThan(200);
	});
});
