import { getLocalCacheEnabled, peekBaseUrls } from '../../settings/settingsService';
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
	baseUrl: string,
	featId: string,
): Promise<CachedRender | null> {
	return getPersistedRender('feat', urlKey, baseUrl, featId);
}

/** Store a feat render in the persistent cache. */
export async function setPersistedFeat(
	urlKey: string,
	baseUrl: string,
	featIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('feat', urlKey, baseUrl, featIds, value);
}

/** Get the persisted list of available feats for a source. */
export async function getPersistedFeatIds(urlKey: string, baseUrl: string): Promise<string[]> {
	return getPersistedIds('feat', urlKey, baseUrl);
}

/** Store the list of available feats for a source. */
export async function setPersistedFeatIds(
	urlKey: string,
	baseUrl: string,
	featIds: string[],
): Promise<void> {
	return setPersistedIds('feat', urlKey, baseUrl, featIds);
}

export interface FeatDownloadResult {
	total: number;
	failed: number;
}

/** Download every online feat for every configured source into the local cache. */
export async function downloadAllFeats(): Promise<FeatDownloadResult> {
	if (!(await getLocalCacheEnabled())) {
		throw new Error('Local caching is disabled.');
	}

	const urls = await peekBaseUrls();
	let total = 0;
	let failed = 0;

	for (const [urlKey, configuredBaseUrl] of Object.entries(urls)) {
		const baseUrl = configuredBaseUrl.trim();
		if (!baseUrl) continue;

		try {
			await preloadAllFeatIds(urlKey, baseUrl);
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to load feat names for ${urlKey}`, error);
			failed++;
			continue;
		}

		const featIds = featIdCache.get(urlKey);
		total += featIds.length;
		for (const featId of featIds) {
			try {
				if (!await ensureFeatCached(featId, urlKey, baseUrl)) failed++;
			} catch (error: unknown) {
				console.warn(`DnD Wiki: Failed to cache feat ${featId} from ${urlKey}`, error);
				failed++;
			}
		}
	}

	return { total, failed };
}
