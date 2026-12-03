import {
	clearPersistedContent,
	countPersistedRenders,
	getPersistedIds,
	getPersistedRender,
	setPersistedIds,
	setPersistedRender,
} from '../../cache/localCache';
import type { CachedRender } from '../../cache/renderCache';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import {
	backgroundIdCache,
	clearBackgroundMemoryCache,
	ensureBackgroundCached,
	preloadAllBackgroundIds,
} from './backgroundService';

export async function getPersistedBackground(urlKey: string, backgroundId: string): Promise<CachedRender | null> {
	return getPersistedRender('background', urlKey, backgroundId);
}

export async function setPersistedBackground(
	urlKey: string,
	backgroundIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('background', urlKey, backgroundIds, value);
}

export async function getPersistedBackgroundIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('background', urlKey);
}

export async function setPersistedBackgroundIds(urlKey: string, backgroundIds: string[]): Promise<void> {
	return setPersistedIds('background', urlKey, backgroundIds);
}

export interface BackgroundDownloadResult {
	total: number;
	failed: number;
}

export interface BackgroundDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export async function getBackgroundDownloadProgress(
	urlKey: string,
	baseUrl: string,
): Promise<BackgroundDownloadProgress> {
	await preloadAllBackgroundIds(urlKey, baseUrl);
	const backgroundIds = await getPersistedBackgroundIds(urlKey);
	return {
		completed: await countPersistedRenders('background', urlKey, backgroundIds),
		total: backgroundIds.length,
		failed: 0,
	};
}

export async function downloadBackgroundsForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: BackgroundDownloadProgress) => void,
): Promise<BackgroundDownloadResult> {
	if (!(await getLocalCacheEnabled())) throw new Error('Local caching is disabled.');
	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedContent('background', urlKey);
	clearBackgroundMemoryCache(urlKey);
	await preloadAllBackgroundIds(urlKey, normalizedBaseUrl);
	const persistedBackgroundIds = await getPersistedBackgroundIds(urlKey);
	const backgroundIds = persistedBackgroundIds.length
		? persistedBackgroundIds
		: backgroundIdCache.get(urlKey);
	const total = backgroundIds.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < backgroundIds.length; index++) {
		const backgroundId = backgroundIds[index];
		try {
			if (!await ensureBackgroundCached(backgroundId, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache background ${backgroundId} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
