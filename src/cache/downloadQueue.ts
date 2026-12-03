export interface DownloadProgress {
	completed: number;
	total: number;
	failed: number;
}

export interface DownloadResult {
	total: number;
	failed: number;
}

export type DownloadTaskStatus = 'idle' | 'queued' | 'running' | 'completed' | 'failed';

export interface DownloadTaskUpdate {
	id: string;
	label: string;
	status: DownloadTaskStatus;
	progress: DownloadProgress;
	result?: DownloadResult;
	error?: unknown;
}

export interface DownloadTask {
	id: string;
	label: string;
	run: (onProgress: (progress: DownloadProgress) => void) => Promise<DownloadResult>;
	onComplete?: (result: DownloadResult) => void;
	onError?: (error: unknown) => void;
}

interface QueueEntry {
	task: DownloadTask;
	status: DownloadTaskStatus;
	progress: DownloadProgress;
}

type DownloadQueueListener = (update: DownloadTaskUpdate) => void;

/** Run downloads one at a time and prevent duplicate queued tasks. */
class DownloadQueue {
	private readonly pending: QueueEntry[] = [];
	private readonly entries = new Map<string, QueueEntry>();
	private readonly listeners = new Set<DownloadQueueListener>();
	private processing = false;

	enqueue(task: DownloadTask): boolean {
		if (this.entries.has(task.id)) return false;

		const entry: QueueEntry = {
			task,
			status: 'queued',
			progress: { completed: 0, total: 0, failed: 0 },
		};
		this.entries.set(task.id, entry);
		this.pending.push(entry);
		this.notify(entry);
		this.startProcessing();
		return true;
	}

	subscribe(listener: DownloadQueueListener): () => void {
		this.listeners.add(listener);
		for (const entry of this.entries.values()) listener(this.toUpdate(entry));
		return () => this.listeners.delete(listener);
	}

	private startProcessing(): void {
		if (this.processing) return;
		this.processing = true;
		void this.processQueue().catch((error: unknown) => {
			console.error('DnD Wiki: Download queue failed', error);
			this.processing = false;
		});
	}

	private async processQueue(): Promise<void> {
		try {
			while (this.pending.length) {
				const entry = this.pending.shift();
				if (!entry) continue;

				entry.status = 'running';
				this.notify(entry);
				try {
					const result = await entry.task.run((progress) => {
						entry.progress = progress;
						this.notify(entry);
					});
					entry.status = 'completed';
					entry.progress = {
						completed: result.total,
						total: result.total,
						failed: result.failed,
					};
					this.notify(entry, result);
					entry.task.onComplete?.(result);
				} catch (error: unknown) {
					entry.status = 'failed';
					this.notify(entry, undefined, error);
					entry.task.onError?.(error);
				}
				this.entries.delete(entry.task.id);
			}
		} finally {
			this.processing = false;
			if (this.pending.length) this.startProcessing();
		}
	}

	private notify(entry: QueueEntry, result?: DownloadResult, error?: unknown): void {
		const update = this.toUpdate(entry, result, error);
		for (const listener of this.listeners) listener(update);
	}

	private toUpdate(
		entry: QueueEntry,
		result?: DownloadResult,
		error?: unknown,
	): DownloadTaskUpdate {
		return {
			id: entry.task.id,
			label: entry.task.label,
			status: entry.status,
			progress: entry.progress,
			result,
			error,
		};
	}
}

export const downloadQueue = new DownloadQueue();
