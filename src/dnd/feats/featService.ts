import { IdCache } from '../../cache/idCache';
import { RenderCache } from '../../cache/renderCache';
import type { CachedRender } from '../../cache/renderCache';
import {
	getPersistedFeat,
	getPersistedFeatIds,
	setPersistedFeat,
	setPersistedFeatIds,
} from './featCache';
import { fetchPageContentWithSlugFallbacks, is2024Source } from '../../utils/wikiPageFetcher';
import { nameToSlugs } from '../../utils/text';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import { loadFromLinks, loadFromTable, LoaderConfig } from '../../utils/wikiIndexLoader';
import {
	getCachedHomebrewFeatIds,
	getSimpleCachedHomebrewContent,
	hasCachedHomebrewFile,
	homebrewFeats,
} from '../../homebrew/homebrewService';

export const featIdCache = new IdCache();
const featRenderCache = new RenderCache<CachedRender>();

export function clearFeatMemoryCache(urlKey: string): void {
	featIdCache.clear(urlKey);
	featRenderCache.clear(urlKey);
}

export async function ensureFeatCached(
	featName: string,
	urlKey: string,
	baseUrl: string,
): Promise<CachedRender | null> {
	const featIds = nameToSlugs(featName);
	if (!featIds.length) return null;
	const isHomebrew = hasCachedHomebrewFile(featName, homebrewFeats);
	const homebrew = await getSimpleCachedHomebrewContent(featName, homebrewFeats);
	if (isHomebrew) {
		featIdCache.addMany(urlKey, featIds);
		return homebrew;
	}
	for (const featId of featIds) {
		const existing = featRenderCache.get(urlKey, featId);
		if (existing) return existing;
	}
	const localCacheEnabled = await getLocalCacheEnabled();
	if (localCacheEnabled) {
		for (const featId of featIds) {
			const existing = await getPersistedFeat(urlKey, featId);
			if (existing) {
				for (const cachedFeatId of featIds) featRenderCache.set(urlKey, cachedFeatId, existing);
				return existing;
			}
		}
	}
	const fetched = await fetchPageContentWithSlugFallbacks(baseUrl, 'feat', featName);
	if (!fetched.ok) return null;

	const cached: CachedRender = {
		title: fetched.titleText || featName,
		html: fetched.contentHtml,
	};
	for (const featId of featIds) featRenderCache.set(urlKey, featId, cached);
	if (localCacheEnabled) {
		try {
			await setPersistedFeat(urlKey, featIds, cached);
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save feat to the local cache', error);
		}
	}
	return cached;
}

export async function preloadAllFeatIds(urlKey: string, baseUrl: string): Promise<void> {
	featIdCache.addMany(urlKey, getCachedHomebrewFeatIds());
	const localCacheEnabled = await getLocalCacheEnabled();
	if (localCacheEnabled) {
		try {
			const cachedFeatIds = await getPersistedFeatIds(urlKey);
			if (cachedFeatIds.length) {
				featIdCache.addMany(urlKey, cachedFeatIds);
				return;
			}
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to load feat IDs from the local cache', error);
		}
	}

	const config: LoaderConfig = {
		baseUrl,
		indexPath: '/feats',
		linkPattern: /^\/feat:([^\s"'>]+)$/i,
		tableRowSelector: 'table tr',
		tableCellSelector: 'td',
		replacePatterns: [['(ua)', ''], ['(UA)', '']],
		filterFn: (name: string) => !name.includes('Alltoc'),
	};

	const is2024 = is2024Source(baseUrl);
	const featIds = is2024
		? await loadFromTable(config)
		: await loadFromLinks(config);
	if (featIds.size) {
		featIdCache.addMany(urlKey, featIds);
		if (localCacheEnabled) {
			try {
				await setPersistedFeatIds(urlKey, Array.from(featIds));
			} catch (error: unknown) {
				console.warn('DnD Wiki: Failed to save feat IDs to the local cache', error);
			}
		}
		return;
	}
}
