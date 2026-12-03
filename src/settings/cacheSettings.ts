import { Setting, type ButtonComponent } from 'obsidian';
import { clearCache, downloadFeats, downloadLineages } from '../cache/cacheActions';
import {
	getLocalCacheEnabled,
	peekBaseUrls,
	setLocalCacheEnabled,
} from './settingsService';
import { downloadQueue, type DownloadTask, type DownloadTaskUpdate } from '../cache/downloadQueue';

function updateFeatDownloadDisplay(
	progress: HTMLProgressElement,
	status: HTMLElement,
	button: ButtonComponent | undefined,
	update: DownloadTaskUpdate,
): void {
	if (update.status === 'queued') {
		button?.setDisabled(true);
		progress.hidden = false;
		status.hidden = false;
		progress.removeAttribute('max');
		progress.removeAttribute('value');
		status.setText(`${update.progress.completed - update.progress.failed} / ${update.progress.total}`);
		return;
	}

	if (update.status === 'running') {
		button?.setDisabled(true);
		progress.hidden = false;
		status.hidden = false;
		const { completed, total, failed } = update.progress;
		if (total > 0) {
			progress.max = total;
			progress.value = completed;
		} else {
			progress.removeAttribute('max');
			progress.removeAttribute('value');
		}
		status.setText(`${completed - failed} / ${total}`);
		return;
	}

	if (update.status === 'completed' && update.result) {
		button?.setDisabled(false);
		progress.hidden = false;
		status.hidden = false;
		progress.max = Math.max(update.result.total, 1);
		progress.value = update.result.total;
		status.setText(`${update.result.total - update.result.failed} / ${update.result.total}`);
		return;
	}

	progress.hidden = false;
	status.hidden = false;
	button?.setDisabled(false);
	progress.removeAttribute('max');
	progress.removeAttribute('value');
	status.setText(`${update.progress.completed - update.progress.failed} / ${update.progress.total}`);
}

/** Render one queued download option with its progress display. */
export function renderDownloadSetting(
	setting: Setting,
	taskId: string,
	label: string,
	run: DownloadTask['run'],
): void {
	const progress = setting.controlEl.createEl('progress', {
		cls: 'dnd-wiki-cache-progress',
	});
	const status = setting.controlEl.createDiv('dnd-wiki-cache-download-status');
	progress.hidden = true;
	status.hidden = true;
	let button: ButtonComponent | undefined;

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
		if (update.id === taskId) updateFeatDownloadDisplay(progress, status, button, update);
	});
}

export function renderFeatDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`feats:${urlKey}`,
		`Feats (${urlKey})`,
		onProgress => downloadFeats(urlKey, baseUrl, onProgress),
	);
}

export function renderLineageDownloadSetting(setting: Setting, urlKey: string, baseUrl: string): void {
	renderDownloadSetting(
		setting,
		`lineages:${urlKey}`,
		`Lineages (${urlKey})`,
		onProgress => downloadLineages(urlKey, baseUrl, onProgress),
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
	for (const [urlKey, baseUrl] of entries) {
		const sourceSetting = new Setting(parent).setName(urlKey);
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

/** Render the local-cache settings and content download controls. */
export async function displayCacheSettings(containerEl: HTMLElement): Promise<void> {
	containerEl.empty();
	const enabled = await getLocalCacheEnabled();

	new Setting(containerEl)
		.setName('Cache')
		.setHeading();

	new Setting(containerEl)
		.setName('Enable local cache')
		.setDesc('Save downloaded content locally so it can be used offline.')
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
}
