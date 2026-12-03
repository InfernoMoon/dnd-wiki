import { getLocalCacheEnabled } from '../../settings/settingsService';
import type { CachedRender } from '../../cache/renderCache';
import {
	getPersistedIds,
	getPersistedRender,
	setPersistedIds,
	setPersistedRender,
} from '../../cache/localCache';
import { ensureFeatCached, featIdCache, preloadAllFeatIds } from './featService';

/** Get a persisted feat render for a source. */
export async function getPersistedFeat(
	urlKey: string,
	featId: string,
): Promise<CachedRender | null> {
	return getPersistedRender('feat', urlKey, featId);
}

/** Store a feat render in the persistent cache. */
export async function setPersistedFeat(
	urlKey: string,
	featIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('feat', urlKey, featIds, value);
}

/** Get the persisted list of available feats for a source. */
export async function getPersistedFeatIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('feat', urlKey);
}

/** Store the list of available feats for a source. */
export async function setPersistedFeatIds(
	urlKey: string,
	featIds: string[],
): Promise<void> {
	return setPersistedIds('feat', urlKey, featIds);
}

export interface FeatDownloadResult {
	total: number;
	failed: number;
}

export interface FeatDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

/** Download every feat for one configured source into the local cache. */
export async function downloadFeatsForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: FeatDownloadProgress) => void,
): Promise<FeatDownloadResult> {
	if (!(await getLocalCacheEnabled())) {
		throw new Error('Local caching is disabled.');
	}

	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await preloadAllFeatIds(urlKey, normalizedBaseUrl);
	const featIds = featIdCache.get(urlKey);
	const total = featIds.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < featIds.length; index++) {
		const featId = featIds[index];
		try {
			if (!await ensureFeatCached(featId, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache feat ${featId} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
