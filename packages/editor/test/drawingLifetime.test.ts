import { describe, it, expect, vi, afterEach } from 'vitest';
import { readBlockState } from '../src/blockState';
import { SourceHolder } from '../src/sourceHolder';
import { BlockController } from '../src/blockController';
import type { BlockSource, SourceHost, SourceKind } from '../src/blockSource';

afterEach(() => { vi.unstubAllGlobals(); });

describe('a block that is let go of', () => {
	it('ends what a source began to watch when it was let go of while loading', async () => {
		let watching = false;
		let finish: () => void = () => {};
		const source: BlockSource = {
			load: async parsed => {
				await new Promise<void>(r => { finish = r; });
				watching = true;
				return { kind: 'table', parsed };
			},
			dispose: () => { watching = false; },
		} as unknown as BlockSource;
		const kind: SourceKind = { matches: () => true, create: () => source };
		const sources = new SourceHolder([kind], {} as SourceHost);
		const read = readBlockState('version: 2\ncolumns: []\nrows: []\n', false, sources, undefined);
		sources.dispose();
		finish();
		await read;
		expect(watching).toBe(false);
	});

	it('stops asking whether the block is on the page once the block is gone', () => {
		const frames: Array<() => void> = [];
		vi.stubGlobal('window', { requestAnimationFrame: (f: () => void) => { frames.push(f); } });
		const ctl = new BlockController({
			note: {} as never, cacheKey: 'k', sourcePath: 'n.md', sourceKinds: [],
			container: () => ({ isConnected: false }) as HTMLElement,
		} as unknown as ConstructorParameters<typeof BlockController>[0]);
		(ctl as unknown as { recheckViewModeOnAttach: (s: string) => void }).recheckViewModeOnAttach('live');
		frames.shift()!();
		expect(frames, 'it waits for the next frame while the block is there').toHaveLength(1);
		ctl.dispose();
		frames.shift()!();
		expect(frames).toHaveLength(0);
	});
});
