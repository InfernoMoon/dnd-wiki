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
import { getClassNames } from '../../data/staticData';
import { getPrimarySlug } from '../../utils/text';
import {
	clearClassMemoryCache,
	ensureClassCached,
} from './class';

export async function getPersistedClass(urlKey: string, classId: string): Promise<CachedRender | null> {
	return getPersistedRender('class', urlKey, classId);
}

export async function setPersistedClass(
	urlKey: string,
	classIds: string[],
	value: CachedRender,
): Promise<void> {
	return setPersistedRender('class', urlKey, classIds, value);
}

export async function getPersistedClassIds(urlKey: string): Promise<string[]> {
	return getPersistedIds('class', urlKey);
}

export async function preloadAllClassIds(urlKey: string): Promise<void> {
	if (!(await getLocalCacheEnabled())) return;
	const cachedIds = await getPersistedClassIds(urlKey);
	if (cachedIds.length) return;
	const classIds = getClassNames().map(getPrimarySlug).filter(Boolean);
	await setPersistedIds('class', urlKey, classIds);
}

export interface ClassDownloadResult {
	total: number;
	failed: number;
}

export interface ClassDownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export async function getClassDownloadProgress(urlKey: string): Promise<ClassDownloadProgress> {
	await preloadAllClassIds(urlKey);
	const classIds = await getPersistedClassIds(urlKey);
	return {
		completed: await countPersistedRenders('class', urlKey, classIds),
		total: classIds.length,
		failed: 0,
	};
}

export async function downloadClassesForSource(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: ClassDownloadProgress) => void,
): Promise<ClassDownloadResult> {
	if (!(await getLocalCacheEnabled())) throw new Error('Local caching is disabled.');
	const normalizedBaseUrl = baseUrl.trim();
	if (!normalizedBaseUrl) return { total: 0, failed: 0 };

	await clearPersistedContent('class', urlKey);
	clearClassMemoryCache(urlKey);
	await preloadAllClassIds(urlKey);
	const classIds = await getPersistedClassIds(urlKey);
	const total = classIds.length;
	let failed = 0;
	onProgress?.({ completed: 0, total, failed });

	for (let index = 0; index < classIds.length; index++) {
		const classId = classIds[index];
		try {
			if (!await ensureClassCached(classId, urlKey, normalizedBaseUrl)) failed++;
		} catch (error: unknown) {
			console.warn(`DnD Wiki: Failed to cache class ${classId} from ${urlKey}`, error);
			failed++;
		}
		onProgress?.({ completed: index + 1, total, failed });
	}

	return { total, failed };
}
