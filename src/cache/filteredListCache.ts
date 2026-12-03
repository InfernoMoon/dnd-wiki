export interface FilteredListCacheItem {
	readonly name: string;
	buildCacheKey(urlKey: string): string;
}

/** In-memory cache for filtered list results. */
export class FilteredListCache<TItem extends FilteredListCacheItem, TValue> {
	private readonly values = new Map<string, TValue>();
	private readonly sourceKeys = new Map<string, string>();

	get(urlKey: string, item: TItem): TValue | null {
		return this.values.get(item.buildCacheKey(urlKey)) ?? null;
	}

	set(urlKey: string, item: TItem, value: TValue): void {
		const cacheKey = item.buildCacheKey(urlKey);
		this.values.set(cacheKey, value);
		this.sourceKeys.set(cacheKey, urlKey);
	}

	clear(urlKey: string): void {
		for (const [cacheKey, sourceKey] of this.sourceKeys) {
			if (sourceKey === urlKey) {
				this.values.delete(cacheKey);
				this.sourceKeys.delete(cacheKey);
			}
		}
	}
}
