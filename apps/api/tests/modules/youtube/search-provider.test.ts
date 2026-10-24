import { vi } from 'vitest';
import type { Client, SearchResult } from 'youtubei';

const { fetchInitial, fetchContinuation } = vi.hoisted(() => ({
    fetchInitial: vi.fn(),
    fetchContinuation: vi.fn(),
}));

vi.mock('@/modules/youtube/fetch-search-page', () => ({
    fetchSearchInitialPage: fetchInitial,
    fetchSearchContinuationPage: fetchContinuation,
}));

import { describe, expect, it } from 'vitest';

import { createInnertubeSearchProvider } from '@/modules/youtube/search-provider';

const client = {} as Client;
const page = { items: [], continuation: null, metadata: {}, searchResult: {} };

describe('createInnertubeSearchProvider', () => {
    it('delegates initial and continuation searches to the existing page fetchers', async () => {
        fetchInitial.mockResolvedValue(page);
        fetchContinuation.mockResolvedValue(page);
        const provider = createInnertubeSearchProvider(client);
        const existing = {} as SearchResult<'video'>;

        await expect(provider.searchInitial('เพลงรัก')).resolves.toBe(page);
        await expect(provider.searchContinuation('next-token', existing)).resolves.toBe(page);

        expect(fetchInitial).toHaveBeenCalledWith(client, 'เพลงรัก');
        expect(fetchContinuation).toHaveBeenCalledWith(client, 'next-token', existing);
    });
});
