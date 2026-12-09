import { normalizePath, type Plugin } from 'obsidian';
import type { CachedRender } from './renderCache';

interface LocalCacheData {
	version: 1;
	data: Record<string, Record<string, unknown>>;
	ids: Record<string, Record<string, string[]>>;
	renders: Record<string, Record<string, Record<string, CachedRender>>>;
}

function createEmptyCache(): LocalCacheData {
	return {
		version: 1,
		data: {},
		ids: {},
		renders: {},
	};
}

let pluginRef: Plugin | undefined;
let loadedCache: LocalCacheData | null = null;
let loadingCache: Promise<void> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

/** Connect the persistent cache to the active plugin instance. */
export function configureLocalCache(plugin: Plugin): void {
	pluginRef = plugin;
	loadedCache = null;
	loadingCache = null;
	writeQueue = Promise.resolve();
}

function getCachePath(): string | null {
	const plugin = pluginRef;
	if (!plugin) return null;

	const pluginDirectory = plugin.manifest.dir
		?? `${plugin.app.vault.configDir}/plugins/${plugin.manifest.id}`;
	return normalizePath(`${pluginDirectory}/cache.json`);
}

function isCachedRender(value: unknown): value is CachedRender {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return typeof record.title === 'string' && typeof record.html === 'string';
}

function isLegacySourceKey(sourceKey: string): boolean {
	if (!sourceKey.startsWith('[')) return false;
	try {
		const parsed: unknown = JSON.parse(sourceKey);
		return Array.isArray(parsed)
			&& parsed.length === 2
			&& parsed.every((part): part is string => typeof part === 'string');
	} catch {
		return false;
	}
}

function parseSourceCaches(value: unknown): Record<string, Record<string, CachedRender>> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};

	const sources: Record<string, Record<string, CachedRender>> = {};
	const sourceRecords = value as Record<string, unknown>;
	for (const [sourceKey, sourceValue] of Object.entries(sourceRecords)) {
		if (isLegacySourceKey(sourceKey)) continue;
		if (typeof sourceValue !== 'object' || sourceValue === null || Array.isArray(sourceValue)) continue;
		const sourceCache: Record<string, CachedRender> = {};
		const entryRecords = sourceValue as Record<string, unknown>;
		for (const [entryId, entryValue] of Object.entries(entryRecords)) {
			if (isCachedRender(entryValue)) sourceCache[entryId] = entryValue;
		}
		if (Object.keys(sourceCache).length) sources[sourceKey] = sourceCache;
	}

	return sources;
}

function parseIdCaches(value: unknown): Record<string, string[]> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};

	const sources: Record<string, string[]> = {};
	for (const [sourceKey, sourceValue] of Object.entries(value)) {
		if (isLegacySourceKey(sourceKey)) continue;
		if (!Array.isArray(sourceValue)) continue;
		const ids = sourceValue.filter((id): id is string => typeof id === 'string' && Boolean(id));
		if (ids.length) sources[sourceKey] = Array.from(new Set(ids));
	}

	return sources;
}

function parseDataCaches(value: unknown): Record<string, Record<string, unknown>> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};

	const contentTypes: Record<string, Record<string, unknown>> = {};
	const contentRecords = value as Record<string, unknown>;
	for (const [contentType, contentValue] of Object.entries(contentRecords)) {
		if (typeof contentValue !== 'object' || contentValue === null || Array.isArray(contentValue)) continue;
		const sources: Record<string, unknown> = {};
		const sourceRecords = contentValue as Record<string, unknown>;
		for (const [sourceKey, sourceValue] of Object.entries(sourceRecords)) {
			if (isLegacySourceKey(sourceKey)) continue;
			sources[sourceKey] = sourceValue;
		}
		if (Object.keys(sources).length) contentTypes[contentType] = sources;
	}

	return contentTypes;
}

function parseCacheData(value: unknown): LocalCacheData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return createEmptyCache();
	const record = value as Record<string, unknown>;
	if (record.version !== 1) return createEmptyCache();
	const data = parseDataCaches(record.data);
	const ids: Record<string, Record<string, string[]>> = {};
	if (typeof record.ids === 'object' && record.ids !== null && !Array.isArray(record.ids)) {
		for (const [contentType, contentValue] of Object.entries(record.ids)) {
			const sources = parseIdCaches(contentValue);
			if (Object.keys(sources).length) ids[contentType] = sources;
		}
	}

	if (typeof record.renders === 'object' && record.renders !== null && !Array.isArray(record.renders)) {
		const renders: Record<string, Record<string, Record<string, CachedRender>>> = {};
		for (const [contentType, contentValue] of Object.entries(record.renders)) {
			const sources = parseSourceCaches(contentValue);
			if (Object.keys(sources).length) renders[contentType] = sources;
		}
		return { version: 1, data, ids, renders };
	}

	// Migrate the original feat-only cache format to the generic render format.
	const legacyFeats = parseSourceCaches(record.feats);
	return Object.keys(legacyFeats).length
		? { version: 1, data, ids, renders: { feat: legacyFeats } }
		: { version: 1, data, ids, renders: {} };
}

async function ensureCacheLoaded(): Promise<void> {
	if (loadedCache) return;
	if (loadingCache) return loadingCache;

	loadingCache = (async () => {
		const cachePath = getCachePath();
		if (!cachePath || !pluginRef) {
			loadedCache = createEmptyCache();
			return;
		}

		try {
			const raw = await pluginRef.app.vault.adapter.read(cachePath);
			loadedCache = parseCacheData(JSON.parse(raw) as unknown);
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to load local cache from ${cachePath}`, error);
			loadedCache = createEmptyCache();
		}
	})();

	try {
		await loadingCache;
	} finally {
		loadingCache = null;
	}
}

async function saveCache(): Promise<void> {
	const cachePath = getCachePath();
	const plugin = pluginRef;
	const cache = loadedCache;
	if (!cachePath || !plugin || !cache) return;

	const serialized = JSON.stringify(cache, null, '\t');
	writeQueue = writeQueue
		.catch(() => undefined)
		.then(() => plugin.app.vault.adapter.write(cachePath, serialized));
	await writeQueue;
}


/** Get a persisted rendered entry for a content type and source. */
export async function getPersistedRender(
	contentType: string,
	urlKey: string,
	entryId: string,
): Promise<CachedRender | null> {
	await ensureCacheLoaded();
	return loadedCache?.renders[contentType]?.[urlKey]?.[entryId] ?? null;
}

/** Store a rendered entry for a content type and source. */
export async function setPersistedRender(
	contentType: string,
	urlKey: string,
	entryIds: string[],
	value: CachedRender,
): Promise<void> {
	await ensureCacheLoaded();
	if (!loadedCache || !entryIds.length) return;

	const contentCache = loadedCache.renders[contentType] ?? {};
	const sourceCache = contentCache[urlKey] ?? {};
	for (const entryId of entryIds) sourceCache[entryId] = value;
	contentCache[urlKey] = sourceCache;
	loadedCache.renders[contentType] = contentCache;
	await saveCache();
}

/** Get persisted source data for a content type. */
export async function getPersistedData(contentType: string, urlKey: string): Promise<unknown> {
	await ensureCacheLoaded();
	return loadedCache?.data[contentType]?.[urlKey] ?? null;
}

/** Store source data for a content type. */
export async function setPersistedData(
	contentType: string,
	urlKey: string,
	value: unknown,
): Promise<void> {
	await ensureCacheLoaded();
	if (!loadedCache) return;

	const contentCache = loadedCache.data[contentType] ?? {};
	contentCache[urlKey] = value;
	loadedCache.data[contentType] = contentCache;
	await saveCache();
}

/** Count persisted rendered entries for a content type and source. */
export async function countPersistedRenders(
	contentType: string,
	urlKey: string,
	entryIds: string[],
): Promise<number> {
	await ensureCacheLoaded();
	const sourceCache = loadedCache?.renders[contentType]?.[urlKey];
	if (!sourceCache) return 0;
	return Array.from(new Set(entryIds)).filter(entryId => Boolean(sourceCache[entryId])).length;
}

/** Get persisted IDs for a content type and source. */
export async function getPersistedIds(
	contentType: string,
	urlKey: string,
): Promise<string[]> {
	await ensureCacheLoaded();
	return loadedCache?.ids[contentType]?.[urlKey] ?? [];
}

/** Store available IDs for a content type and source. */
export async function setPersistedIds(
	contentType: string,
	urlKey: string,
	ids: string[],
): Promise<void> {
	await ensureCacheLoaded();
	if (!loadedCache || !ids.length) return;

	const contentCache = loadedCache.ids[contentType] ?? {};
	contentCache[urlKey] = Array.from(new Set(ids));
	loadedCache.ids[contentType] = contentCache;
	await saveCache();
}

/** Remove all persisted IDs and renders for one content type and source. */
export async function clearPersistedContent(contentType: string, urlKey: string): Promise<void> {
	await ensureCacheLoaded();
	if (!loadedCache) return;

	delete loadedCache.ids[contentType]?.[urlKey];
	delete loadedCache.renders[contentType]?.[urlKey];
	delete loadedCache.data[contentType]?.[urlKey];
	await saveCache();
}

/** Remove the persistent offline cache file. */
export async function clearLocalCache(): Promise<void> {
	await ensureCacheLoaded();
	const cachePath = getCachePath();
	const plugin = pluginRef;
	if (!cachePath || !plugin) return;

	writeQueue = writeQueue
		.catch(() => undefined)
		.then(async () => {
			if (await plugin.app.vault.adapter.exists(cachePath)) {
				await plugin.app.vault.adapter.remove(cachePath);
			}
		});
	await writeQueue;
	loadedCache = createEmptyCache();
}
