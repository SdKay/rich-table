import type { Scope } from './host';

/** What ends with one drawing: whoever made it calls `end()` when the drawing is replaced or removed. */
export interface EndableScope extends Scope {
	end(): void;
}

export function createScope(): EndableScope {
	const cleanups: Array<() => void> = [];
	let ended = false;
	return {
		// A drawing still under way may register after its scope ended; nothing would run that later.
		register: cleanup => { if (ended) cleanup(); else cleanups.push(cleanup); },
		registerDomEvent: (target, type, handler) => {
			if (ended) return;
			target.addEventListener(type, handler as EventListener);
			cleanups.push(() => target.removeEventListener(type, handler as EventListener));
		},
		end: () => { ended = true; for (const cleanup of cleanups.splice(0).reverse()) cleanup(); },
	};
}
