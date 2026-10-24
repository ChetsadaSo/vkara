import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    buildSearchPageCacheKey,
    createSearchPageCache,
    getUsableSearchPageCacheEntry,
    type SearchPageResponse,
} from '@/modules/youtube/search-result-cache';

const response = (id: string): SearchPageResponse => ({
    items: [
        {
            id,
            duration: 180,
            duration_formatted: '3:00',
            title: id,
            type: 'video',
            uploadedAt: '',
            url: `https://www.youtube.com/watch?v=${id}`,
            views: 0,
            channels: [{ name: 'Channel', verified: false }],
            thumbnails: [],
        },
    ],
    continuation: null,
});

describe('createSearchPageCache', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns a cached response before its TTL and misses after expiry', () => {
        const cache = createSearchPageCache({ ttlMs: 100 });
        const value = response('cached');
        cache.set('key', value);

        expect(cache.get('key')).toEqual(value);
        vi.advanceTimersByTime(101);
        expect(cache.get('key')).toBeUndefined();
    });

    it('evicts the oldest entry when the bounded cache is full', () => {
        const cache = createSearchPageCache({ maxEntries: 2 });
        cache.set('first', response('first'));
        vi.advanceTimersByTime(1);
        cache.set('second', response('second'));
        vi.advanceTimersByTime(1);
        cache.set('third', response('third'));

        expect(cache.get('first')).toBeUndefined();
        expect(cache.get('second')).toEqual(response('second'));
        expect(cache.get('third')).toEqual(response('third'));
        expect(cache.size()).toBe(2);
    });

    it('keeps search mode in the cache key', () => {
        expect(buildSearchPageCacheKey(' เพลงรัก ', 'general')).not.toBe(
            buildSearchPageCacheKey('เพลงรัก', 'karaoke'),
        );
        expect(buildSearchPageCacheKey(' เพลงรัก ', 'general')).toBe(
            buildSearchPageCacheKey('เพลงรัก', 'general'),
        );
    });

    it('rejects a cached page after its continuation is no longer active', () => {
        const cache = createSearchPageCache();
        const key = buildSearchPageCacheKey('เพลงรัก', 'karaoke');
        const value = { ...response('cached'), continuation: 'next-token' };
        cache.set(key, value);

        expect(getUsableSearchPageCacheEntry(cache, key, new Set(['next-token']))).toEqual(value);
        expect(getUsableSearchPageCacheEntry(cache, key, new Set())).toBeUndefined();
    });
});
