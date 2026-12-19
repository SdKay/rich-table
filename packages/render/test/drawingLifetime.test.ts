import { describe, it, expect } from 'vitest';
import { createScope } from '../src/scope';
import { commitDrawing } from '../src/commitDrawing';

describe('createScope', () => {
	it('undoes at once what is registered after it ended', () => {
		const scope = createScope();
		scope.end();
		let undone = 0;
		scope.register(() => { undone++; });
		expect(undone).toBe(1);
	});

	it('adds no document listener after it ended', () => {
		const added: string[] = [];
		const target = { addEventListener: (t: string) => { added.push(t); }, removeEventListener: () => {} } as unknown as Document;
		const scope = createScope();
		scope.end();
		scope.registerDomEvent(target, 'click', () => {});
		expect(added).toEqual([]);
	});
});

describe('a drawing that goes wrong', () => {
	it('does not leave the block marked as swapping when putting the drawing in place throws', () => {
		let swapping = false;
		const container = { empty: () => { throw new Error('gone'); } } as unknown as HTMLElement;
		expect(() => commitDrawing(container, {} as HTMLElement, 'k', { begin: () => { swapping = true; }, end: () => { swapping = false; } })).toThrow('gone');
		expect(swapping).toBe(false);
	});

});
