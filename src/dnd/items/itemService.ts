import { IdCache } from '../../cache/idCache';
import { RenderCache } from '../../cache/renderCache';
import type { CachedRender } from '../../cache/renderCache';
import {
	getPersistedItem,
	getPersistedItemIds,
	getPersistedItemIndex,
	setPersistedItem,
	setPersistedItemIds,
	setPersistedItemIndex,
} from './itemCache';
import { requestUrl } from 'obsidian';
import { displayNameFromSlug, nameToSlugs } from '../../utils/text';
import { fetchPageContentWithSlugFallbacks, is2024Source } from '../../utils/wikiPageFetcher';
import { loadFromTable, LoaderConfig } from '../../utils/wikiIndexLoader';
import { getHomebrewMagicItemTypes, STATIC_ITEM_TYPES } from '../../data/staticData';
import { getCachedHomebrewItemContent, getCachedHomebrewItemIds } from '../../homebrew/homebrewService';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import { FilteredListCache } from '../../cache/filteredListCache';
import { ItemListCacheItem } from './itemListCacheItem';

export const itemIdCache = new IdCache();
const itemRenderCache = new RenderCache<CachedRender>();
const itemTypeCache = new Map<string, string>();

function cacheItemTypes(items: ItemIndexEntry[]): void {
	for (const item of items) {
		if (item.type) itemTypeCache.set(item.type.toLowerCase(), item.type);
	}
}

export type { CachedItemMetadata as ItemIndexEntry } from './itemCache';
import type { CachedItemMetadata as ItemIndexEntry } from './itemCache';

export interface ItemIndex {
	document: Document | null;
	items: ItemIndexEntry[];
}

const itemIndexCache = new Map<string, ItemIndex>();
export const itemListCache = new FilteredListCache<ItemListCacheItem, string[]>();

export function clearItemMemoryCache(urlKey: string): void {
	itemIdCache.clear(urlKey);
	itemRenderCache.clear(urlKey);
	itemListCache.clear(urlKey);
	for (const key of itemIndexCache.keys()) {
		if (key.startsWith(`${urlKey}|`)) itemIndexCache.delete(key);
	}
}

export function getItemIndexPath(baseUrl: string): string {
	return is2024Source(baseUrl) ? '/magic-item:all' : '/wondrous-items';
}

export function getItemCollectionName(_baseUrl: string): string {
	return 'Magic Items';
}

export async function ensureItemCached(
	itemName: string,
	urlKey: string,
	baseUrl: string,
): Promise<CachedRender | null> {
	const itemIds = nameToSlugs(itemName);
	if (!itemIds.length) return null;

	const homebrew = await getCachedHomebrewItemContent(itemName);
	if (homebrew) {
		itemIdCache.addMany(urlKey, itemIds);
		return homebrew;
	}

	for (const itemId of itemIds) {
		const existing = itemRenderCache.get(urlKey, itemId);
		if (existing) return existing;
	}
	if (await getLocalCacheEnabled()) {
		for (const itemId of itemIds) {
			const existing = await getPersistedItem(urlKey, itemId);
			if (existing) {
				for (const cachedItemId of itemIds) itemRenderCache.set(urlKey, cachedItemId, existing);
				return existing;
			}
		}
	}

	const itemPageType = is2024Source(baseUrl) ? 'magic-item' : 'wondrous-items';
	const fetched = await fetchPageContentWithSlugFallbacks(baseUrl, itemPageType, itemName);
	if (!fetched.ok) return null;

	const cached: CachedRender = {
		title: fetched.titleText || displayNameFromSlug(itemIds[0]),
		html: fetched.contentHtml,
	};
	for (const itemId of itemIds) {
		itemRenderCache.set(urlKey, itemId, cached);
	}
	if (await getLocalCacheEnabled()) {
		try {
			await setPersistedItem(urlKey, itemIds, cached);
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save item to the local cache', error);
		}
	}
	return cached;
}

export function getItemTypeSuggestions(): string[] {
	return Array.from(new Set([
		...STATIC_ITEM_TYPES,
		...getHomebrewMagicItemTypes(),
		...itemTypeCache.values(),
	]))
		.sort((a, b) => a.localeCompare(b));
}

export async function getItemIndex(
	urlKey: string,
	baseUrl: string,
	refresh = false,
): Promise<ItemIndex | null> {
	const cacheKey = `${urlKey}|${getItemIndexPath(baseUrl)}`;
	const existing = refresh ? undefined : itemIndexCache.get(cacheKey);
	if (existing) return existing;

	if (!refresh && await getLocalCacheEnabled()) {
		const cachedItems = await getPersistedItemIndex(urlKey);
		if (cachedItems.length) {
			cacheItemTypes(cachedItems);
			const cachedIndex: ItemIndex = { document: null, items: cachedItems };
			itemIndexCache.set(cacheKey, cachedIndex);
			return cachedIndex;
		}
	}

	try {
		const base = baseUrl.replace(/\/$/, '');
		const response = await requestUrl({
			url: `${base}${getItemIndexPath(baseUrl)}`,
			method: 'GET',
		});
		if (response.status < 200 || response.status >= 300) return null;

		const document = new DOMParser().parseFromString(response.text, 'text/html');
		const index: ItemIndex = {
			document,
			items: extractItemIndexEntries(document),
		};
		cacheItemTypes(index.items);
		itemIndexCache.set(cacheKey, index);
		if (await getLocalCacheEnabled()) {
			try {
				await setPersistedItemIndex(urlKey, index.items);
			} catch (error: unknown) {
				console.warn('DnD Wiki: Failed to save item index to the local cache', error);
			}
		}
		return index;
	} catch {
		return null;
	}
}

export async function preloadAllItemIds(urlKey: string, baseUrl: string): Promise<void> {
	itemIdCache.addMany(urlKey, getCachedHomebrewItemIds());
	const localCacheEnabled = await getLocalCacheEnabled();
	if (localCacheEnabled) {
		try {
			const cachedItemIds = await getPersistedItemIds(urlKey);
			if (cachedItemIds.length) {
				itemIdCache.addMany(urlKey, cachedItemIds);
				cacheItemTypes(await getPersistedItemIndex(urlKey));
				return;
			}
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to load item IDs from the local cache', error);
		}
	}
	const rowProcessor = (row: Element, _name: string): void => {
		const cells = Array.from(row.querySelectorAll('td'));
		const nameIndex = cells.findIndex(cell => !!cell.querySelector('a[href]'));
		const type = (cells[nameIndex + 1]?.textContent || '').trim();
		if (type) itemTypeCache.set(type.toLowerCase(), type);
	};

	const config: Omit<LoaderConfig, 'indexPath'> = {
		baseUrl,
		tableRowSelector: 'table tr',
		tableCellSelector: 'td a[href]',
		rowProcessor,
	};
	const [wondrousIds, magicItemIds] = await Promise.all([
		loadFromTable({ ...config, indexPath: '/wondrous-items' }),
		loadFromTable({ ...config, indexPath: '/magic-item:all' }),
	]);
	itemIdCache.addMany(urlKey, wondrousIds);
	itemIdCache.addMany(urlKey, magicItemIds);
	if (localCacheEnabled) {
		try {
			await setPersistedItemIds(urlKey, Array.from(new Set([...wondrousIds, ...magicItemIds])));
		} catch (error: unknown) {
			console.warn('DnD Wiki: Failed to save item IDs to the local cache', error);
		}
	}
}

function extractItemIndexEntries(root: Document | Element): ItemIndexEntry[] {
	const rows = Array.from(root.querySelectorAll('table tr'));
	const items: ItemIndexEntry[] = [];

	for (const row of rows) {
		const cells = Array.from(row.querySelectorAll('td'));
		const nameIndex = cells.findIndex(cell => !!cell.querySelector('a[href]'));
		if (nameIndex === -1) continue;

		const name = cells[nameIndex].querySelector('a[href]')?.textContent?.trim() ?? '';
		if (!name) continue;

		const type = cells[nameIndex + 1]?.textContent?.trim() ?? '';
		const attunementText = cells[nameIndex + 2]?.textContent ?? '';
		items.push({
			name,
			type,
			level: getItemLevel(row),
			requiresAttunement: /attuned/i.test(attunementText),
		});
	}

	return items;
}

function getItemLevel(row: Element): number | null {
	const tabId = row.closest('[id^="wiki-tab-0-"]')?.id ?? '';
	const match = /^wiki-tab-0-(\d+)$/.exec(tabId);
	return match ? Number.parseInt(match[1], 10) : null;
}
