import { IdCache } from '../../cache/idCache';
import { RenderCache } from '../../cache/renderCache';
import type { CachedRender } from '../../cache/renderCache';
import {
	getPersistedLineage,
	getPersistedLineageIds,
	setPersistedLineage,
	setPersistedLineageIds,
} from './lineageCache';
import { fetchPageContentWithSlugFallbacks, is2024Source } from '../../utils/wikiPageFetcher';
import { nameToSlugs } from '../../utils/text';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import { loadFromLinks, loadFromTable, LoaderConfig } from '../../utils/wikiIndexLoader';
import {
	getCachedHomebrewLineageIds,
	getSimpleCachedHomebrewContent,
	hasCachedHomebrewFile,
	homebrewLineages,
} from '../../homebrew/homebrewService';

export const lineageIdCache = new IdCache();
const lineageRenderCache = new RenderCache<CachedRender>();

export function clearLineageMemoryCache(urlKey: string): void {
	lineageIdCache.clear(urlKey);
	lineageRenderCache.clear(urlKey);
}

function cleanLineageTitle(title: string): string {
	return title.replace(/^Lineage:\s*/i, '');
}

export async function ensureLineageCached(
	lineageName: string,
	urlKey: string,
	baseUrl: string,
): Promise<CachedRender | null> {
	const lineageIds = nameToSlugs(lineageName);
	if (!lineageIds.length) return null;
	const isHomebrew = hasCachedHomebrewFile(lineageName, homebrewLineages);
	const homebrew = await getSimpleCachedHomebrewContent(lineageName, homebrewLineages);
	if (isHomebrew) {
		lineageIdCache.addMany(urlKey, lineageIds);
		return homebrew;
	}
	for (const lineageId of lineageIds) {
		const existing = lineageRenderCache.get(urlKey, lineageId);
		if (existing) return existing;
	}
	if (await getLocalCacheEnabled()) {
		for (const lineageId of lineageIds) {
			const existing = await getPersistedLineage(urlKey, lineageId);
			if (existing) {
				for (const cachedLineageId of lineageIds) lineageRenderCache.set(urlKey, cachedLineageId, existing);
				return existing;
			}
		}
	}
	const lineagePageType = is2024Source(baseUrl) ? 'species' : 'lineage';
	const fetched = await fetchPageContentWithSlugFallbacks(baseUrl, lineagePageType, lineageName);
	if (!fetched.ok) return null;

	const cached: CachedRender = {
		title: cleanLineageTitle(fetched.titleText || lineageName),
		html: fetched.contentHtml,
	};
	for (const lineageId of lineageIds) lineageRenderCache.set(urlKey, lineageId, cached);
	if (await getLocalCacheEnabled()) {
		try {
			await setPersistedLineage(urlKey, lineageIds, cached);
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save lineage to the local cache', error);
		}
	}
	return cached;
}

export async function preloadAllLineageIds(urlKey: string, baseUrl: string): Promise<void> {
	lineageIdCache.addMany(urlKey, getCachedHomebrewLineageIds());
	const localCacheEnabled = await getLocalCacheEnabled();
	if (localCacheEnabled) {
		try {
			const cachedLineageIds = await getPersistedLineageIds(urlKey);
			if (cachedLineageIds.length) {
				lineageIdCache.addMany(urlKey, cachedLineageIds);
				return;
			}
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to load lineage IDs from the local cache', error);
		}
	}
	const is2024 = is2024Source(baseUrl);

	if (is2024) {
		const tableConfig: Omit<LoaderConfig, 'indexPath'> = {
			baseUrl,
			tableRowSelector: 'table tr',
			tableCellSelector: 'td',
			replacePatterns: [['Lineage: ', ''], ['Species: ', ''], ['(ua)', ''], ['(UA)', '']],
		};
		const [lineageIds, speciesIds] = await Promise.all([
			loadFromTable({ ...tableConfig, indexPath: '/lineage' }),
			loadFromTable({ ...tableConfig, indexPath: '/species:all' }),
		]);
		const allLineageIds = new Set([...lineageIds, ...speciesIds]);
		lineageIdCache.addMany(urlKey, allLineageIds);
		if (localCacheEnabled) {
			try {
				await setPersistedLineageIds(urlKey, Array.from(allLineageIds));
			} catch (error: unknown) {
				console.warn('DnD Wiki: Failed to save lineage IDs to the local cache', error);
			}
		}
		return;
	}

	const config: LoaderConfig = {
		baseUrl,
		indexPath: '/lineage',
		linkPattern: /^\/lineage:([^\s"'>]+)$/i,
		tableRowSelector: 'table tr',
		tableCellSelector: 'td',
	};
	const lineageIds = await loadFromLinks(config);
	lineageIdCache.addMany(urlKey, lineageIds);
	if (localCacheEnabled) {
		try {
			await setPersistedLineageIds(urlKey, Array.from(lineageIds));
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save lineage IDs to the local cache', error);
		}
	}
}
