import { describe, expect, it } from 'vitest';

import {
    buildYoutubeSearchQuery,
    resolveYoutubeSearchMode,
} from '@/modules/youtube/search-query';

describe('buildYoutubeSearchQuery', () => {
    it('expands a Thai Karaoke query with Thai and English markers', () => {
        expect(buildYoutubeSearchQuery('เพลงรัก', 'karaoke')).toBe('เพลงรัก karaoke คาราโอเกะ');
    });

    it('expands an English Karaoke query once', () => {
        expect(buildYoutubeSearchQuery('song artist', 'karaoke')).toBe(
            'song artist karaoke คาราโอเกะ',
        );
    });

    it('does not duplicate markers when the query is already expanded', () => {
        const query = 'เพลงรัก karaoke คาราโอเกะ';
        expect(buildYoutubeSearchQuery(query, 'karaoke')).toBe(query);
        expect(buildYoutubeSearchQuery(buildYoutubeSearchQuery(query, 'karaoke'), 'karaoke')).toBe(
            query,
        );
    });

    it('leaves general and empty queries unchanged', () => {
        expect(buildYoutubeSearchQuery('เพลงรัก', 'general')).toBe('เพลงรัก');
        expect(buildYoutubeSearchQuery('   ', 'karaoke')).toBe('');
    });
});

describe('resolveYoutubeSearchMode', () => {
    it('preserves an explicit mode', () => {
        expect(resolveYoutubeSearchMode('general', 'karaoke เพลง')).toBe('general');
        expect(resolveYoutubeSearchMode('karaoke', 'เพลง')).toBe('karaoke');
    });

    it('infers Karaoke mode for legacy marker-prefixed queries', () => {
        expect(resolveYoutubeSearchMode(undefined, 'karaoke เพลงรัก')).toBe('karaoke');
        expect(resolveYoutubeSearchMode(undefined, 'เพลงรัก คาราโอเกะ')).toBe('karaoke');
    });

    it('defaults omitted mode to general', () => {
        expect(resolveYoutubeSearchMode(undefined, 'เพลงรัก')).toBe('general');
    });
});
