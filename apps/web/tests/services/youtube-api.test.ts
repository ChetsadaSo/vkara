import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn() }));

vi.mock('@/services/client/api-client', () => ({ apiPost }));

import { searchYoutube } from '@/services/youtube-api';

describe('searchYoutube', () => {
    beforeEach(() => {
        apiPost.mockReset();
        apiPost.mockResolvedValue({ items: [], continuation: null });
    });

    it('sends the original Thai query with Karaoke mode instead of prefixing it', async () => {
        const signal = new AbortController().signal;

        await searchYoutube({ query: 'เพลงรัก', isKaraoke: true, signal });

        expect(apiPost).toHaveBeenCalledWith(
            '/search',
            { query: 'เพลงรัก', mode: 'karaoke' },
            signal,
        );
    });

    it('sends general mode and preserves the continuation token', async () => {
        await searchYoutube({
            query: 'song artist',
            isKaraoke: false,
            continuation: 'next-token',
        });

        expect(apiPost).toHaveBeenCalledWith(
            '/search',
            { query: 'song artist', mode: 'general', continuation: 'next-token' },
            undefined,
        );
    });
});
