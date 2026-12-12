import type { Host } from './host';

/** The icon a banner shows, by what it says. */
export type BannerIcon = 'arrow-up-circle' | 'file-question' | 'alert-triangle';

export interface BannerOptions {
	/** More under the message, such as the parse error. */
	detail?: string;
	/** The block as written, shown under the banner. */
	source?: string;
	/** A button under the message; the host that has somewhere to send the reader gives one. */
	button?: { label: string; onClick: () => void };
}

/**
 * Adds a banner to `el` saying why a block has no table, and the block as written: a reader cannot tell a blank space
 * from a broken page. One drawing for every host; what differs between them is the button.
 */
export function addBlockBanner(el: HTMLElement, host: Host, icon: BannerIcon, message: string, options: BannerOptions = {}): void {
	const doc = el.ownerDocument;
	const banner = doc.createElement('div');
	banner.className = 'bt-version-banner';
	const iconEl = doc.createElement('span');
	iconEl.className = 'bt-version-banner-icon';
	host.icon(iconEl, icon);
	const body = doc.createElement('div');
	body.className = 'bt-version-banner-body';
	const text = doc.createElement('span');
	text.textContent = message;
	body.appendChild(text);
	if (options.detail) {
		const more = doc.createElement('span');
		more.className = 'bt-version-banner-detail';
		more.textContent = options.detail;
		body.appendChild(more);
	}
	if (options.button) {
		const button = doc.createElement('button');
		button.className = 'bt-version-banner-btn';
		button.textContent = options.button.label;
		button.addEventListener('click', options.button.onClick);
		body.appendChild(button);
	}
	banner.append(iconEl, body);
	el.appendChild(banner);
	if (options.source !== undefined) {
		const pre = doc.createElement('pre');
		pre.className = 'bt-unread-source';
		pre.textContent = options.source;
		el.appendChild(pre);
	}
}
