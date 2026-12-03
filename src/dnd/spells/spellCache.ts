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
	clearSpellMemoryCache,
	ensureSpellCached,
	spellIdCache,
	preloadAllSpellNames,
} from './spellUtils';

export async function getPersistedSpell(urlKey: string, spellId: string): Promise<CachedRender | null> {
	return getPersistedRender('spell', urlKey, spellId);
}

export async function setPersistedSpell(
	urlKey: string,
	spellIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('spell', urlKey, spellIds, value);
}

export async function getPersistedSpellIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('spell', urlKey);
}

export async function setPersistedSpellIds(urlKey: string, spellIds: string[]): Promise<void> {
	return setPersistedIds('spell', urlKey, spellIds);
}

export interface SpellDownloadResult {
	total: number;
	failed: number;
}

export interface SpellDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export async function getSpellDownloadProgress(
	urlKey: string,
	baseUrl: string,
): Promise<SpellDownloadProgress> {
	await preloadAllSpellNames(urlKey, baseUrl);
	const spellIds = await getPersistedSpellIds(urlKey);
	return {
		completed: await countPersistedRenders('spell', urlKey, spellIds),
		total: spellIds.length,
		failed: 0,
	};
}

export async function downloadSpellsForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: SpellDownloadProgress) => void,
): Promise<SpellDownloadResult> {
	if (!(await getLocalCacheEnabled())) throw new Error('Local caching is disabled.');
	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedContent('spell', urlKey);
	clearSpellMemoryCache(urlKey);
	await preloadAllSpellNames(urlKey, normalizedBaseUrl);
	const persistedSpellIds = await getPersistedSpellIds(urlKey);
	const spellIds = persistedSpellIds.length ? persistedSpellIds : spellIdCache.get(urlKey);
	const total = spellIds.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < spellIds.length; index++) {
		const spellId = spellIds[index];
		try {
			if (!await ensureSpellCached(spellId, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache spell ${spellId} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
