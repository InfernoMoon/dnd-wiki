import { IdCache } from '../../cache/idCache';
import { RenderCache } from '../../cache/renderCache';
import type { CachedRender } from '../../cache/renderCache';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import {
	getPersistedBackground,
	getPersistedBackgroundIds,
	setPersistedBackground,
	setPersistedBackgroundIds,
} from './backgroundCache';
import { fetchPageContentWithSlugFallbacks, is2024Source } from '../../utils/wikiPageFetcher';
import { nameToSlugs } from '../../utils/text';
import { loadFromLinks, loadFromTable, LoaderConfig } from '../../utils/wikiIndexLoader';
import {
	getCachedHomebrewBackgroundIds,
	getSimpleCachedHomebrewContent,
	hasCachedHomebrewFile,
	homebrewBackgrounds,
} from '../../homebrew/homebrewService';

export const backgroundIdCache = new IdCache();
const backgroundRenderCache = new RenderCache<CachedRender>();

export function clearBackgroundMemoryCache(urlKey: string): void {
	backgroundIdCache.clear(urlKey);
	backgroundRenderCache.clear(urlKey);
}

function cleanBackgroundTitle(title: string): string {
	return title.replace(/^Background:\s*/i, '');
}

export async function ensureBackgroundCached(
	backgroundName: string,
	urlKey: string,
	baseUrl: string,
): Promise<CachedRender | null> {
	const backgroundIds = nameToSlugs(backgroundName);
	if (!backgroundIds.length) return null;
	const isHomebrew = hasCachedHomebrewFile(backgroundName, homebrewBackgrounds);
	const homebrew = await getSimpleCachedHomebrewContent(backgroundName, homebrewBackgrounds);
	if (isHomebrew) {
		backgroundIdCache.addMany(urlKey, backgroundIds);
		return homebrew;
	}
	for (const backgroundId of backgroundIds) {
		const existing = backgroundRenderCache.get(urlKey, backgroundId);
		if (existing) return existing;
	}
	if (await getLocalCacheEnabled()) {
		for (const backgroundId of backgroundIds) {
			const existing = await getPersistedBackground(urlKey, backgroundId);
			if (existing) {
				for (const cachedBackgroundId of backgroundIds) backgroundRenderCache.set(urlKey, cachedBackgroundId, existing);
				return existing;
			}
		}
	}
	const fetched = await fetchPageContentWithSlugFallbacks(baseUrl, 'background', backgroundName);
	if (!fetched.ok) return null;

	const cached: CachedRender = {
		title: cleanBackgroundTitle(fetched.titleText || backgroundName),
		html: fetched.contentHtml,
	};
	for (const backgroundId of backgroundIds) backgroundRenderCache.set(urlKey, backgroundId, cached);
	if (await getLocalCacheEnabled()) {
		try {
			await setPersistedBackground(urlKey, backgroundIds, cached);
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save background to the local cache', error);
		}
	}
	return cached;
}

export async function preloadAllBackgroundIds(urlKey: string, baseUrl: string): Promise<void> {
	backgroundIdCache.addMany(urlKey, getCachedHomebrewBackgroundIds());
	const localCacheEnabled = await getLocalCacheEnabled();
	if (localCacheEnabled) {
		try {
			const cachedBackgroundIds = await getPersistedBackgroundIds(urlKey);
			if (cachedBackgroundIds.length) {
				backgroundIdCache.addMany(urlKey, cachedBackgroundIds);
				return;
			}
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to load background IDs from the local cache', error);
		}
	}
	const config: LoaderConfig = {
		baseUrl,
		indexPath: '/backgrounds',
		linkPattern: /^\/background:([^\s"'>]+)$/i,
		tableRowSelector: 'table tr',
		tableCellSelector: 'td',
		replacePatterns: [['Background: ', ''], ['(ua)', ''], ['(UA)', '']],
		filterFn: (name: string) => !name.toLowerCase().endsWith('toc1'),
	};

	const backgroundIds = is2024Source(baseUrl)
		? await loadFromTable(config)
		: await loadFromLinks(config);
	backgroundIdCache.addMany(urlKey, backgroundIds);
	if (localCacheEnabled) {
		try {
			await setPersistedBackgroundIds(urlKey, Array.from(backgroundIds));
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save background IDs to the local cache', error);
		}
	}
}
