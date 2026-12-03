import { Notice } from 'obsidian';
import { clearLocalCache } from './localCache';
import {
	getFeatDownloadProgress,
	downloadFeatsForSource,
	type FeatDownloadProgress,
	type FeatDownloadResult,
} from '../dnd/feats/featCache';
import {
	getLineageDownloadProgress,
	downloadLineagesForSource,
	type LineageDownloadProgress,
	type LineageDownloadResult,
} from '../dnd/lineages/lineageCache';

/** Start downloading feats and optionally report progress to the caller. */
export function downloadFeats(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: FeatDownloadProgress) => void,
): Promise<FeatDownloadResult> {
	return downloadFeatsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted feat progress for one source without downloading content. */
export function getFeatProgress(
	urlKey: string,
	baseUrl: string,
): Promise<FeatDownloadProgress> {
	return getFeatDownloadProgress(urlKey, baseUrl);
}

/** Download lineages for one configured source and report progress. */
export function downloadLineages(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: LineageDownloadProgress) => void,
): Promise<LineageDownloadResult> {
	return downloadLineagesForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted lineage progress for one source without downloading content. */
export function getLineageProgress(
	urlKey: string,
	baseUrl: string,
): Promise<LineageDownloadProgress> {
	return getLineageDownloadProgress(urlKey, baseUrl);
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
