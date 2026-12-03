import type { CachedRender } from '../../cache/renderCache';
import {
	clearPersistedContent,
	countPersistedRenders,
	getPersistedIds,
	getPersistedRender,
	setPersistedIds,
	setPersistedRender,
} from '../../cache/localCache';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import {
	clearLineageMemoryCache,
	ensureLineageCached,
	lineageIdCache,
	preloadAllLineageIds,
} from './lineageService';

/** Get a persisted lineage render for a source. */
export async function getPersistedLineage(
	urlKey: string,
	lineageId: string,
): Promise<CachedRender | null> {
	return getPersistedRender('lineage', urlKey, lineageId);
}

/** Store a lineage render in the persistent cache. */
export async function setPersistedLineage(
	urlKey: string,
	lineageIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('lineage', urlKey, lineageIds, value);
}

/** Get the persisted list of available lineages for a source. */
export async function getPersistedLineageIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('lineage', urlKey);
}

/** Store the list of available lineages for a source. */
export async function setPersistedLineageIds(
	urlKey: string,
	lineageIds: string[],
): Promise<void> {
	return setPersistedIds('lineage', urlKey, lineageIds);
}

/** Return the current persisted lineage count for one source without downloading content. */
export async function getLineageDownloadProgress(
	urlKey: string,
	baseUrl: string,
): Promise<LineageDownloadProgress> {
	await preloadAllLineageIds(urlKey, baseUrl);
	const lineageIds = await getPersistedLineageIds(urlKey);
	return {
		completed: await countPersistedRenders('lineage', urlKey, lineageIds),
		total: lineageIds.length,
		failed: 0,
	};
}

export interface LineageDownloadResult {
	total: number;
	failed: number;
}

export interface LineageDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

/** Download every lineage for one configured source into the local cache. */
export async function downloadLineagesForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: LineageDownloadProgress) => void,
): Promise<LineageDownloadResult> {
	if (!(await getLocalCacheEnabled())) {
		throw new Error('Local caching is disabled.');
	}

	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedContent('lineage', urlKey);
	clearLineageMemoryCache(urlKey);
	await preloadAllLineageIds(urlKey, normalizedBaseUrl);
	const persistedLineageIds = await getPersistedLineageIds(urlKey);
	const lineageIds = persistedLineageIds.length ? persistedLineageIds : lineageIdCache.get(urlKey);
	const total = lineageIds.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < lineageIds.length; index++) {
		const lineageId = lineageIds[index];
		try {
			if (!await ensureLineageCached(lineageId, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache lineage ${lineageId} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
