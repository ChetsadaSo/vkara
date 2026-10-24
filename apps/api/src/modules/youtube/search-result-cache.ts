import type { YoutubeSearchMode } from '@vkara/validators/youtube/http';
import type { YouTubeVideo } from '@vkara/youtube';

export type SearchPageResponse = {
    items: YouTubeVideo[];
    continuation: string | null;
};

type SearchPageCacheOptions = {
    ttlMs?: number;
    maxEntries?: number;
};

type CacheEntry = {
    value: SearchPageResponse;
    expiresAt: number;
};

export type SearchPageCache = {
    get(key: string): SearchPageResponse | undefined;
    set(key: string, value: SearchPageResponse): void;
    clear(): void;
    size(): number;
};

const DEFAULT_TTL_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 100;

const normalizeCachePart = (value: string): string =>
    value.normalize('NFKC').toLocaleLowerCase('th').replace(/\s+/gu, ' ').trim();

export function buildSearchPageCacheKey(query: string, mode: YoutubeSearchMode): string {
    return `${mode}:${normalizeCachePart(query)}`;
}

export function createSearchPageCache(options: SearchPageCacheOptions = {}): SearchPageCache {
    const ttlMs = Math.max(1, options.ttlMs ?? DEFAULT_TTL_MS);
    const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
    const entries = new Map<string, CacheEntry>();

    const removeExpired = (): void => {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (entry.expiresAt <= now) {
                entries.delete(key);
            }
        }
    };

    return {
        get(key: string): SearchPageResponse | undefined {
            const entry = entries.get(key);
            if (!entry) {
                return undefined;
            }

            if (entry.expiresAt <= Date.now()) {
                entries.delete(key);
                return undefined;
            }

            return entry.value;
        },

        set(key: string, value: SearchPageResponse): void {
            entries.delete(key);
            entries.set(key, { value, expiresAt: Date.now() + ttlMs });
            removeExpired();

            while (entries.size > maxEntries) {
                const oldestKey = entries.keys().next().value as string | undefined;
                if (oldestKey === undefined) {
                    break;
                }
                entries.delete(oldestKey);
            }
        },

        clear(): void {
            entries.clear();
        },

        size(): number {
            removeExpired();
            return entries.size;
        },
    };
}

/** A cached continuation is usable only while its in-memory search shell is still active. */
export function getUsableSearchPageCacheEntry(
    cache: SearchPageCache,
    key: string,
    activeContinuations: ReadonlySet<string>,
): SearchPageResponse | undefined {
    const cached = cache.get(key);
    if (!cached || (cached.continuation && !activeContinuations.has(cached.continuation))) {
        return undefined;
    }

    return cached;
}
