import { Notice } from 'obsidian';
import { clearLocalCache } from './localCache';
import {
	getFeatDownloadProgress,
	downloadFeatsForSource,
	type FeatDownloadProgress,
	type FeatDownloadResult,
} from '../dnd/feats/featCache';
import {
	getLineageDownloadProgress,
	downloadLineagesForSource,
	type LineageDownloadProgress,
	type LineageDownloadResult,
} from '../dnd/lineages/lineageCache';
import {
	downloadItemsForSource,
	getItemDownloadProgress,
	type ItemDownloadProgress,
	type ItemDownloadResult,
} from '../dnd/items/itemCache';
import {
	downloadSpellsForSource,
	getSpellDownloadProgress,
	type SpellDownloadProgress,
	type SpellDownloadResult,
} from '../dnd/spells/spellCache';
import {
	downloadBackgroundsForSource,
	getBackgroundDownloadProgress,
	type BackgroundDownloadProgress,
	type BackgroundDownloadResult,
} from '../dnd/backgrounds/backgroundCache';
import {
	downloadWeaponsForSource,
	getWeaponDownloadProgress,
	type WeaponDownloadProgress,
	type WeaponDownloadResult,
} from '../dnd/weapons/weaponCache';
import {
	downloadClassesForSource,
	getClassDownloadProgress,
	type ClassDownloadProgress,
	type ClassDownloadResult,
} from '../dnd/classes/classCache';

/** Start downloading feats and optionally report progress to the caller. */
export function downloadFeats(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: FeatDownloadProgress) => void,
): Promise<FeatDownloadResult> {
	return downloadFeatsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted feat progress for one source without downloading content. */
export function getFeatProgress(
	urlKey: string,
	baseUrl: string,
): Promise<FeatDownloadProgress> {
	return getFeatDownloadProgress(urlKey, baseUrl);
}

/** Download lineages for one configured source and report progress. */
export function downloadLineages(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: LineageDownloadProgress) => void,
): Promise<LineageDownloadResult> {
	return downloadLineagesForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted lineage progress for one source without downloading content. */
export function getLineageProgress(
	urlKey: string,
	baseUrl: string,
): Promise<LineageDownloadProgress> {
	return getLineageDownloadProgress(urlKey, baseUrl);
}

/** Download magic items for one configured source and report progress. */
export function downloadItems(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: ItemDownloadProgress) => void,
): Promise<ItemDownloadResult> {
	return downloadItemsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted magic-item progress for one source without downloading content. */
export function getItemProgress(
	urlKey: string,
	baseUrl: string,
): Promise<ItemDownloadProgress> {
	return getItemDownloadProgress(urlKey, baseUrl);
}

/** Download spells for one configured source and report progress. */
export function downloadSpells(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: SpellDownloadProgress) => void,
): Promise<SpellDownloadResult> {
	return downloadSpellsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted spell progress for one source without downloading content. */
export function getSpellProgress(
	urlKey: string,
	baseUrl: string,
): Promise<SpellDownloadProgress> {
	return getSpellDownloadProgress(urlKey, baseUrl);
}

/** Download backgrounds for one configured source and report progress. */
export function downloadBackgrounds(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: BackgroundDownloadProgress) => void,
): Promise<BackgroundDownloadResult> {
	return downloadBackgroundsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted background progress for one source without downloading content. */
export function getBackgroundProgress(
	urlKey: string,
	baseUrl: string,
): Promise<BackgroundDownloadProgress> {
	return getBackgroundDownloadProgress(urlKey, baseUrl);
}

/** Download weapons for one configured source and report progress. */
export function downloadWeapons(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: WeaponDownloadProgress) => void,
): Promise<WeaponDownloadResult> {
	return downloadWeaponsForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted weapon progress for one source without downloading content. */
export function getWeaponProgress(
	urlKey: string,
	baseUrl: string,
): Promise<WeaponDownloadProgress> {
	return getWeaponDownloadProgress(urlKey, baseUrl);
}

/** Download classes for one configured source and report progress. */
export function downloadClasses(
	urlKey: string,
	baseUrl: string,
	onProgress?: (progress: ClassDownloadProgress) => void,
): Promise<ClassDownloadResult> {
	return downloadClassesForSource(urlKey, baseUrl, onProgress);
}

/** Read persisted class progress for one source without downloading content. */
export function getClassProgress(urlKey: string): Promise<ClassDownloadProgress> {
	return getClassDownloadProgress(urlKey);
}

/** Clear the local cache and report the result to the user. */
export function clearCache(): void {
	void clearLocalCache()
		.then(() => new Notice('Local cache successfully deleted. Restart Obsidian to see the effect.'))
		.catch((error: unknown) => {
			console.warn('DnD Wiki: Failed to clear the local cache', error);
			new Notice('Failed to clear the local cache. See the console for details.');
		});
}
