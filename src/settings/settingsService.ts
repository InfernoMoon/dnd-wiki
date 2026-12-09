import type { Plugin } from 'obsidian';

/** Data persisted in the plugin's data.json file. */
export interface PluginData {
	baseurl?: string;
	baseurls?: Record<string, string>;
	localCacheEnabled?: boolean;
	homebrewSearchEntireVault?: boolean;
	homebrewFolderPath?: string;
	homebrewClasses?: string[];
	homebrewMagicSchools?: string[];
	homebrewWeaponTypes?: string[];
	homebrewMagicItemTypes?: string[];
	homebrewIgnoredFilePrefixes?: string[];
}

let pluginRef: Plugin | undefined;

/** Connect the settings service to the active plugin instance. */
export function configurePluginRef(plugin: Plugin): void {
	pluginRef = plugin;
}

/** Load the plugin's persisted data, returning empty data when unavailable. */
export async function loadPluginData(): Promise<PluginData> {
	try {
	const data: unknown = await pluginRef?.loadData();
		if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
			return data;
		}
	} catch {
		// Return defaults when the plugin data cannot be read.
	}
	return {};
}

/** Save the plugin's persisted data when the service has been configured. */
export async function savePluginData(data: PluginData): Promise<void> {
	if (pluginRef) await pluginRef.saveData(data);
}

/** Return whether downloaded content should be saved for offline use. */
export async function getLocalCacheEnabled(): Promise<boolean> {
	const settings = await loadPluginData();
	return settings.localCacheEnabled ?? true;
}

/** Save the local-cache preference. */
export async function setLocalCacheEnabled(enabled: boolean): Promise<void> {
	const settings = await loadPluginData();
	settings.localCacheEnabled = enabled;
	await savePluginData(settings);
}

/** Read all configured source URLs. */
export async function peekBaseUrls(): Promise<Record<string, string>> {
	const settings = await loadPluginData();
	return settings.baseurls ?? {};
}

/** Write default source URLs on first install without overwriting user data. */
export async function initializeDefaultUrls(): Promise<void> {
	const settings = await loadPluginData();
	if (!settings.baseurls) {
		settings.baseurls = {
			'5e': 'https://dnd5e.wikidot.com',
			'2024': 'https://dnd2024.wikidot.com',
		};
		await savePluginData(settings);
	}
}

/** Migrate the exact HTTP defaults from older plugin versions to HTTPS. */
export async function migrateDefaultUrlsToHttps(): Promise<void> {
	const settings = await loadPluginData();
	if (!settings.baseurls) return;

	const migrations: Record<string, [string, string]> = {
		'5e': ['http://dnd5e.wikidot.com', 'https://dnd5e.wikidot.com'],
		'2024': ['http://dnd2024.wikidot.com', 'https://dnd2024.wikidot.com'],
	};
	let changed = false;

	for (const [urlKey, [oldUrl, newUrl]] of Object.entries(migrations)) {
		if (settings.baseurls[urlKey] !== oldUrl) continue;
		settings.baseurls[urlKey] = newUrl;
		changed = true;
	}

	if (changed) await savePluginData(settings);
}

/** Save all configured source URLs. */
export async function setBaseUrls(urls: Record<string, string>): Promise<void> {
	const settings = await loadPluginData();
	settings.baseurls = urls;
	await savePluginData(settings);
}
