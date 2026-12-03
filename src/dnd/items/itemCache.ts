import {
	clearPersistedContent,
	countPersistedRenders,
	getPersistedData,
	getPersistedIds,
	getPersistedRender,
	setPersistedData,
	setPersistedIds,
	setPersistedRender,
} from '../../cache/localCache';
import type { CachedRender } from '../../cache/renderCache';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import { getPrimarySlug } from '../../utils/text';
import {
	clearItemMemoryCache,
	ensureItemCached,
	getItemIndex,
} from './itemService';
import type { ItemIndexEntry } from './itemService';
import { itemIdCache } from './itemService';

export interface CachedItemMetadata {
	name: string;
	type: string;
	level: number | null;
	requiresAttunement: boolean;
}

function isCachedItemMetadata(value: unknown): value is CachedItemMetadata {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return typeof record.name === 'string'
		&& typeof record.type === 'string'
		&& (typeof record.level === 'number' || record.level === null)
		&& typeof record.requiresAttunement === 'boolean';
}

export async function getPersistedItem(urlKey: string, itemId: string): Promise<CachedRender | null> {
	return getPersistedRender('item', urlKey, itemId);
}

export async function setPersistedItem(
	urlKey: string,
	itemIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('item', urlKey, itemIds, value);
}

export async function getPersistedItemIndex(urlKey: string): Promise<ItemIndexEntry[]> {
	const value = await getPersistedData('item', urlKey);
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
	return Object.values(value).filter(isCachedItemMetadata);
}

export async function setPersistedItemIndex(
	urlKey: string,
	items: ItemIndexEntry[],
): Promise<void> {
	const metadata: Record<string, CachedItemMetadata> = {};
	for (const item of items) {
		const itemId = getPrimarySlug(item.name);
		if (itemId) metadata[itemId] = item;
	}
	await setPersistedData('item', urlKey, metadata);
	await setPersistedIds('item', urlKey, Object.keys(metadata));
}

export async function getPersistedItemIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('item', urlKey);
}

export async function setPersistedItemIds(urlKey: string, itemIds: string[]): Promise<void> {
	return setPersistedIds('item', urlKey, itemIds);
}

export async function clearPersistedItems(urlKey: string): Promise<void> {
	return clearPersistedContent('item', urlKey);
}

export interface ItemDownloadResult {
	total: number;
	failed: number;
}

export interface ItemDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export async function getItemDownloadProgress(
	urlKey: string,
	baseUrl: string,
): Promise<ItemDownloadProgress> {
	const index = await getItemIndex(urlKey, baseUrl);
	if (!index) return { completed: 0, total: 0, failed: 0 };
	const itemIds = index.items.map(item => getPrimarySlug(item.name)).filter(Boolean);
	return {
		completed: await countPersistedRenders('item', urlKey, itemIds),
		total: itemIds.length,
		failed: 0,
	};
}

export async function downloadItemsForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: ItemDownloadProgress) => void,
): Promise<ItemDownloadResult> {
	if (!(await getLocalCacheEnabled())) {
		throw new Error('Local caching is disabled.');
	}

	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedItems(urlKey);
	clearItemMemoryCache(urlKey);
	const index = await getItemIndex(urlKey, normalizedBaseUrl, true);
	if (!index) return { total: 0, failed: 1 };

	const itemNames = index.items.map(item => item.name);
	const total = itemNames.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < itemNames.length; index++) {
		const itemName = itemNames[index];
		try {
			if (!await ensureItemCached(itemName, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache item ${itemName} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
