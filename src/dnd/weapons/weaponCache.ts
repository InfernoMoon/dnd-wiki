import {
	clearPersistedContent,
	getPersistedData,
	getPersistedIds,
	setPersistedData,
	setPersistedIds,
} from '../../cache/localCache';
import type { CachedRender } from '../../cache/renderCache';
import { getLocalCacheEnabled } from '../../settings/settingsService';
import type { WikiCellTableData } from '../../utils/wikiTable';
import {
	clearWeaponMemoryCache,
	getWeaponIndex,
	getWeaponMasteryTable,
	getWeaponPropertyTable,
} from './weaponService';
import type { WeaponIndex, WeaponIndexEntry } from './weaponTypes';

export interface PersistedWeaponData {
	index: WeaponIndex;
	propertyTable: WikiCellTableData | null;
	masteryTable: WikiCellTableData | null;
}

function isCachedRender(value: unknown): value is CachedRender {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return typeof record.title === 'string' && typeof record.html === 'string';
}

function isWeaponTableRow(value: unknown): value is { headers: string[]; values: string[] } {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return Array.isArray(record.headers)
		&& record.headers.every((header): header is string => typeof header === 'string')
		&& Array.isArray(record.values)
		&& record.values.every((cell): cell is string => typeof cell === 'string');
}

function isWeaponIndexEntry(value: unknown): value is WeaponIndexEntry {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return typeof record.name === 'string'
		&& typeof record.type === 'string'
		&& (record.weaponType === undefined || typeof record.weaponType === 'string')
		&& (record.table === undefined || isWeaponTableRow(record.table))
		&& (record.render === undefined || isCachedRender(record.render));
}

function isWikiCellTableData(value: unknown): value is WikiCellTableData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const rows = (value as Record<string, unknown>).rows;
	return Array.isArray(rows) && rows.every(row => Array.isArray(row)
		&& row.every(cell => typeof cell === 'object'
			&& cell !== null
			&& !Array.isArray(cell)
			&& typeof (cell as Record<string, unknown>).text === 'string'
			&& typeof (cell as Record<string, unknown>).isHeader === 'boolean'));
}

function isWeaponIndex(value: unknown): value is WeaponIndex {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const items = (value as Record<string, unknown>).items;
	return Array.isArray(items) && items.every(isWeaponIndexEntry);
}

function isPersistedWeaponData(value: unknown): value is PersistedWeaponData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return isWeaponIndex(record.index)
		&& (record.propertyTable === null || isWikiCellTableData(record.propertyTable))
		&& (record.masteryTable === null || isWikiCellTableData(record.masteryTable));
}

export async function getPersistedWeaponData(urlKey: string): Promise<PersistedWeaponData | null> {
	const value = await getPersistedData('weapon', urlKey);
	return isPersistedWeaponData(value) ? value : null;
}

export async function setPersistedWeaponData(
	urlKey: string,
	value: PersistedWeaponData,
): Promise<void> {
	await setPersistedData('weapon', urlKey, value);
	await setPersistedIds('weapon', urlKey, value.index.items.map(item => item.name));
}

export async function updatePersistedWeaponData(
	urlKey: string,
	updates: Partial<PersistedWeaponData>,
): Promise<void> {
	const existing = await getPersistedWeaponData(urlKey);
	const index = updates.index ?? existing?.index ?? { items: [] };
	await setPersistedWeaponData(urlKey, {
		index,
		propertyTable: updates.propertyTable ?? existing?.propertyTable ?? null,
		masteryTable: updates.masteryTable ?? existing?.masteryTable ?? null,
	});
}

export async function getPersistedWeaponIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('weapon', urlKey);
}

export interface WeaponDownloadResult {
	total: number;
	failed: number;
}

export interface WeaponDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export async function getWeaponDownloadProgress(
	urlKey: string,
	baseUrl: string,
): Promise<WeaponDownloadProgress> {
	const index = await getWeaponIndex(urlKey, baseUrl, 'all');
	const persisted = await getPersistedWeaponData(urlKey);
	const cachedItems = persisted?.index.items ?? [];
	return {
		completed: cachedItems.filter(item => item.render !== undefined).length,
		total: index.items.length,
		failed: 0,
	};
}

export async function downloadWeaponsForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: WeaponDownloadProgress) => void,
): Promise<WeaponDownloadResult> {
	if (!(await getLocalCacheEnabled())) throw new Error('Local caching is disabled.');
	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedContent('weapon', urlKey);
	clearWeaponMemoryCache(urlKey);
	onProgress?.({ completed: 0, total: 0, failed: 0 });

	try {
		const index = await getWeaponIndex(urlKey, normalizedBaseUrl, 'all', true);
		const propertyTable = await getWeaponPropertyTable(normalizedBaseUrl, urlKey, true);
		const masteryTable = await getWeaponMasteryTable(normalizedBaseUrl, urlKey, true);
		await setPersistedWeaponData(urlKey, { index, propertyTable, masteryTable });
		const total = index.items.length;
		onProgress?.({ completed: total, total, failed: 0 });
		return { total, failed: 0 };
	} catch (error: unknown) {
		console.warn(`DnD Wiki: Failed to cache weapons from ${urlKey}`, error);
		onProgress?.({ completed: 0, total: 0, failed: 1 });
		return { total: 0, failed: 1 };
	}
}
