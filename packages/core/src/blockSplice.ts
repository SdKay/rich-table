import type { BlockLines } from './blockNote';

/** The lines `body` takes between the fences: none for an empty body, else one per line with trailing blank lines dropped. */
function bodyLinesOf(body: string): string[] {
	return body.trimEnd() === '' ? [] : body.trimEnd().split('\n');
}

/**
 * Where a block is once `spliceBlock` has written `body` into it: the opening fence has not moved, the closing one is the
 * body's lines further down. A writer that has a write waiting can say where the next one will find the block without
 * asking the note, which has not changed yet.
 */
export function blockLinesAfter(lines: BlockLines, body: string): BlockLines {
	return { lineStart: lines.lineStart, lineEnd: lines.lineStart + 1 + bodyLinesOf(body).length };
}

/**
 * Replaces the lines between a code block's fences with `body`, leaving every other line as it is.
 * `body` is written at the opening fence's indent, as a block under a list item needs, and with the
 * note's own line ending.
 */
export function spliceBlock(content: string, lineStart: number, lineEnd: number, body: string): string {
	const lines = content.split('\n');
	const fence = lines[lineStart] ?? '';
	const indent = /^[ \t]*/.exec(fence)![0];
	const eol = fence.endsWith('\r') ? '\r' : '';
	const bodyLines = bodyLinesOf(body).map(l => (l === '' ? l : indent + l) + eol);
	return [...lines.slice(0, lineStart + 1), ...bodyLines, ...lines.slice(lineEnd)].join('\n');
}
