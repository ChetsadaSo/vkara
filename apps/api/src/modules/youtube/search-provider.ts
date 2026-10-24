import type { Client, SearchResult } from 'youtubei';

import {
    fetchSearchContinuationPage,
    fetchSearchInitialPage,
    type SearchPageFetchResult,
} from './fetch-search-page';

export interface SearchProvider {
    searchInitial(query: string): Promise<SearchPageFetchResult>;
    searchContinuation(
        continuation: string,
        existingResult?: SearchResult<'video'>,
    ): Promise<SearchPageFetchResult>;
}

/** The current provider adapter; a Data API adapter can implement the same boundary later. */
export function createInnertubeSearchProvider(client: Client): SearchProvider {
    return {
        searchInitial: (query) => fetchSearchInitialPage(client, query),
        searchContinuation: (continuation, existingResult) =>
            fetchSearchContinuationPage(client, continuation, existingResult),
    };
}
