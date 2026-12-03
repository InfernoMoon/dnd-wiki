import { Notice } from 'obsidian';
import { clearLocalCache } from './localCache';
import { downloadAllFeats } from '../dnd/feats/featCache';

/** Download all supported content and report the result to the user. */
export function downloadAll(): void {
	void downloadAllFeats()
		.then(({ total, failed }) => {
			const message = failed
				? `Offline feat download finished: ${total - failed} of ${total} succeeded; ${failed} failed.`
				: `All ${total} feats are available offline.`;
			new Notice(message);
		})
		.catch((error: unknown) => {
			console.error('DnD Wiki: Failed to download all feats', error);
			new Notice('Failed to download all feats. See the console for details.');
		});
}

/** Clear the local cache and report the result to the user. */
export function clearCache(): void {
	void clearLocalCache()
		.then(() => new Notice('Local cache successfully deleted. Restart Obsidian to see the effect.'))
		.catch((error: unknown) => {
			console.warn('DnD Wiki: Failed to clear the local cache', error);
			new Notice('Failed to clear the local cache. See the console for details.');
		});
}
