import { Setting, type ButtonComponent } from 'obsidian';
import {
	clearCache,
	downloadBackgrounds,
	downloadClasses,
	downloadFeats,
	downloadItems,
	downloadLineages,
	downloadSpells,
	downloadWeapons,
	getBackgroundProgress,
	getClassProgress,
	getFeatProgress,
	getItemProgress,
	getLineageProgress,
	getSpellProgress,
	getWeaponProgress,
} from '../cache/cacheActions';
import {
	getLocalCacheEnabled,
	peekBaseUrls,
	setLocalCacheEnabled,
} from './settingsService';
import {
	downloadQueue,
	type DownloadProgress,
	type DownloadTask,
	type DownloadTaskUpdate,
} from '../cache/downloadQueue';

interface ProgressBar {
	container: HTMLElement;
	fill: HTMLElement;
	show: () => void;
	hide: () => void;
	setActive: (active: boolean) => void;
	setComplete: (complete: boolean) => void;
	setIndeterminate: () => void;
	setValue: (completed: number, total: number) => void;
}

function createProgressBar(parent: HTMLElement): ProgressBar {
	const container = parent.createDiv('dnd-wiki-cache-progress');
	const fill = container.createDiv('dnd-wiki-cache-progress-fill');
	container.setAttribute('role', 'progressbar');
	container.hidden = true;

	return {
		container,
		fill,
		show: () => { container.hidden = false; },
		hide: () => { container.hidden = true; },
		setActive: (active) => {
			if (active) container.addClass('dnd-wiki-cache-progress-active');
			else container.removeClass('dnd-wiki-cache-progress-active');
		},
		setComplete: (complete) => {
			if (complete) container.addClass('dnd-wiki-cache-progress-complete');
			else container.removeClass('dnd-wiki-cache-progress-complete');
		},
		setIndeterminate: () => {
			container.addClass('dnd-wiki-cache-progress-indeterminate');
			container.removeAttribute('aria-valuemax');
			container.removeAttribute('aria-valuenow');
		},
		setValue: (completed, total) => {
			const percentage = total > 0 ? Math.min(100, Math.max(0, (completed / total) * 100)) : 0;
			container.removeClass('dnd-wiki-cache-progress-indeterminate');
			container.setAttribute('aria-valuemax', String(total));
			container.setAttribute('aria-valuenow', String(completed));
			fill.setCssProps({ '--dnd-wiki-progress-width': `${percentage}%` });
		},
	};
}

function updateDownloadDisplay(
	progress: ProgressBar,
	status: HTMLElement,
	button: ButtonComponent | undefined,
	update: DownloadTaskUpdate,
): void {
	if (update.status === 'idle') {
		button?.setDisabled(false);
		progress.setActive(false);
		if (update.progress.total > 0) {
			progress.setComplete(update.progress.completed >= update.progress.total);
			progress.show();
			status.hidden = false;
			progress.setValue(update.progress.completed, update.progress.total);
			status.setText(`${update.progress.completed - update.progress.failed} / ${update.progress.total}`);
		} else {
			progress.setComplete(false);
			progress.hide();
			status.hidden = true;
		}
		return;
	}

	if (update.status === 'queued') {
		button?.setDisabled(true);
		progress.setActive(true);
		progress.setComplete(false);
		progress.show();
		status.hidden = false;
		progress.setIndeterminate();
		status.setText(`${update.progress.completed - update.progress.failed} / ${update.progress.total}`);
		return;
	}

	if (update.status === 'running') {
		button?.setDisabled(true);
		progress.setActive(true);
		progress.setComplete(false);
		progress.show();
		status.hidden = false;
		const { completed, total, failed } = update.progress;
		if (total > 0) {
			progress.setValue(completed, total);
		} else {
			progress.setIndeterminate();
		}
		status.setText(`${completed - failed} / ${total}`);
		return;
	}

	if (update.status === 'completed' && update.result) {
		button?.setDisabled(false);
		progress.setActive(false);
		progress.setComplete(update.result.failed === 0 && update.result.total > 0);
		progress.show();
		status.hidden = false;
		progress.setValue(update.result.total, update.result.total);
		status.setText(`${update.result.total - update.result.failed} / ${update.result.total}`);
		return;
	}

	progress.setActive(false);
	progress.setComplete(false);
	progress.show();
	status.hidden = false;
	button?.setDisabled(false);
	progress.setIndeterminate();
	status.setText(`${update.progress.completed - update.progress.failed} / ${update.progress.total}`);
}

/** Render one queued download option with its progress display. */
export function renderDownloadSetting(
	setting: Setting,
	taskId: string,
	label: string,
	run: DownloadTask['run'],
	getInitialProgress: () => Promise<DownloadProgress>,
): void {
	const progress = createProgressBar(setting.controlEl);
	const status = setting.controlEl.createDiv('dnd-wiki-cache-download-status');
	status.hidden = true;
	let button: ButtonComponent | undefined;
	let hasQueueState = false;

	setting.addButton((buttonComponent) => {
		button = buttonComponent;
		buttonComponent.setButtonText('Download/Update').onClick(() => {
			const queued = downloadQueue.enqueue({
				id: taskId,
				label,
				run,
			});
			if (!queued) return;
		});
	});

	downloadQueue.subscribe((update) => {
		if (update.id !== taskId) return;
		hasQueueState = true;
		updateDownloadDisplay(progress, status, button, update);
	});

	void getInitialProgress()
		.then((initialProgress) => {
			if (hasQueueState) return;
			updateDownloadDisplay(progress, status, button, {
				id: taskId,
				label,
				status: 'idle',
				progress: initialProgress,
			});
		})
		.catch((error: unknown) => {
			console.warn(`DnD Wiki: Failed to read cached ${label.toLowerCase()} progress`, error);
		});
}

export function renderFeatDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`feats:${urlKey}`,
		`Feats (${urlKey})`,
		onProgress => downloadFeats(urlKey, baseUrl, onProgress),
		() => getFeatProgress(urlKey, baseUrl),
	);
}

export function renderLineageDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`lineages:${urlKey}`,
		`Lineages (${urlKey})`,
		onProgress => downloadLineages(urlKey, baseUrl, onProgress),
		() => getLineageProgress(urlKey, baseUrl),
	);
}

export function renderItemDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`items:${urlKey}`,
		`Magic Items (${urlKey})`,
		onProgress => downloadItems(urlKey, baseUrl, onProgress),
		() => getItemProgress(urlKey, baseUrl),
	);
}

export function renderSpellDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`spells:${urlKey}`,
		`Spells (${urlKey})`,
		onProgress => downloadSpells(urlKey, baseUrl, onProgress),
		() => getSpellProgress(urlKey, baseUrl),
	);
}

export function renderBackgroundDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`backgrounds:${urlKey}`,
		`Backgrounds (${urlKey})`,
		onProgress => downloadBackgrounds(urlKey, baseUrl, onProgress),
		() => getBackgroundProgress(urlKey, baseUrl),
	);
}

export function renderWeaponDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`weapons:${urlKey}`,
		`Weapons (${urlKey})`,
		onProgress => downloadWeapons(urlKey, baseUrl, onProgress),
		() => getWeaponProgress(urlKey, baseUrl),
	);
}

export function renderClassDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`classes:${urlKey}`,
		`Classes (${urlKey})`,
		onProgress => downloadClasses(urlKey, baseUrl, onProgress),
		() => getClassProgress(urlKey),
	);
}

async function renderConfiguredSourceDownloadSettings(
	setting: Setting,
	renderSource: (setting: Setting, urlKey: string, baseUrl: string) => void,
): Promise<void> {
	const urls = await peekBaseUrls();
	const entries = Object.entries(urls).filter(([, baseUrl]) => Boolean(baseUrl.trim()));
	if (!entries.length) return;

	const parent = setting.settingEl.parentElement;
	if (!parent) return;
	setting.setHeading();
	const insertionPoint = setting.settingEl.nextSibling;
	for (const [urlKey, baseUrl] of entries) {
		const sourceSetting = new Setting(parent).setName(urlKey);
		parent.insertBefore(sourceSetting.settingEl, insertionPoint);
		sourceSetting.settingEl.addClass('dnd-wiki-cache-source-download');
		renderSource(sourceSetting, urlKey, baseUrl);
	}
}

/** Replace a declarative feat entry with one download option per source URL. */
export function renderConfiguredFeatDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderFeatDownloadSetting);
}

/** Replace a declarative lineage entry with one download option per source URL. */
export function renderConfiguredLineageDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderLineageDownloadSetting);
}

/** Replace a declarative item entry with one download option per source URL. */
export function renderConfiguredItemDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderItemDownloadSetting);
}

/** Replace a declarative spell entry with one download option per source URL. */
export function renderConfiguredSpellDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderSpellDownloadSetting);
}

/** Replace a declarative background entry with one download option per source URL. */
export function renderConfiguredBackgroundDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderBackgroundDownloadSetting);
}

/** Replace a declarative weapon entry with one download option per source URL. */
export function renderConfiguredWeaponDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderWeaponDownloadSetting);
}

/** Replace a declarative class entry with one download option per source URL. */
export function renderConfiguredClassDownloadSettings(setting: Setting): Promise<void> {
	return renderConfiguredSourceDownloadSettings(setting, renderClassDownloadSetting);
}

/** Render the local-cache settings and content download controls. */
export async function displayCacheSettings(containerEl: HTMLElement): Promise<void> {
	containerEl.empty();
	const enabled = await getLocalCacheEnabled();

	new Setting(containerEl)
		.setName('Cache')
		.setHeading();

	new Setting(containerEl)
		.setName('Enable local cache')
		.setDesc('Save downloaded content locally so it can be used offline. You might need to restart Obsidian for changes to take full effect.')
		.addToggle((toggle) => {
			toggle.setValue(enabled).onChange((value) => {
				void setLocalCacheEnabled(value)
					.then(() => displayCacheSettings(containerEl))
					.catch((error: unknown) => {
						console.warn('DnD Wiki: Failed to save local-cache setting', error);
					});
			});
		});

	if (!enabled) return;

	new Setting(containerEl)
		.setName('Clear cached content')
		.setDesc('Remove all downloaded content from the local cache.')
		.addButton((button) => {
			button.setButtonText('Clear all').onClick(() => {
				clearCache();
			});
		});

	const downloadDetails = containerEl.createEl('details', {
		cls: 'dnd-wiki-cache-downloads',
	});
	downloadDetails.createEl('summary', { text: 'Download content' });
	const downloadContainer = downloadDetails.createDiv();
	downloadContainer.createEl('p', {
		text: 'Download supported content so it is available offline.',
	});

	const urls = await peekBaseUrls();
	const entries = Object.entries(urls).filter(([, baseUrl]) => Boolean(baseUrl.trim()));
	if (!entries.length) {
		downloadContainer.createEl('p', { text: 'No source URLs configured.' });
		return;
	}

	const renderGroup = (
		name: string,
		renderSource: (setting: Setting, urlKey: string, baseUrl: string) => void,
	): void => {
		new Setting(downloadContainer).setName(name).setHeading();
		for (const [urlKey, baseUrl] of entries) {
			const sourceSetting = new Setting(downloadContainer).setName(urlKey);
			sourceSetting.settingEl.addClass('dnd-wiki-cache-source-download');
			renderSource(sourceSetting, urlKey, baseUrl);
		}
	};

	renderGroup('Feats', renderFeatDownloadSetting);
	renderGroup('Lineages', renderLineageDownloadSetting);
	renderGroup('Magic Items', renderItemDownloadSetting);
	renderGroup('Spells', renderSpellDownloadSetting);
	renderGroup('Backgrounds', renderBackgroundDownloadSetting);
	renderGroup('Weapons', renderWeaponDownloadSetting);
	renderGroup('Classes', renderClassDownloadSetting);
}
