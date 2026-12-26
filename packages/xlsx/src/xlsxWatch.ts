import type { XlsxFiles } from './xlsxFiles';

/** An external program can save several times for one edit. */
export const XLSX_REFRESH_DELAY_MS = 400;

export interface XlsxWatch {
	stop(): void;
}

export interface XlsxWatchHandlers {
	/** The file changed or was deleted. Calls inside one delay window collapse into one. */
	onRefresh(): void;
	/** The file is now at `file`. Immediate: a rename is a single deliberate action. */
	onRenamed?(file: string): void;
}

/** Watches one file of a host's, saying once that it changed for a burst of saves. Nothing when the host cannot watch. */
export function watchXlsxFile(files: Pick<XlsxFiles, 'watch'>, file: string, handlers: XlsxWatchHandlers): XlsxWatch {
	let timer: number | null = null;
	const cancel = () => {
		if (timer !== null) window.clearTimeout(timer);
		timer = null;
	};
	const stop = files.watch?.(file, {
		onChange: () => {
			cancel();
			timer = window.setTimeout(() => { timer = null; handlers.onRefresh(); }, XLSX_REFRESH_DELAY_MS);
		},
		onRename: path => handlers.onRenamed?.(path),
	});
	return { stop: () => { cancel(); stop?.(); } };
}
