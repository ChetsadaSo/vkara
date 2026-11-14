import { describe, expect, it } from 'vitest';

import { hasPlaybackIntentChanged } from '@/lib/active-playback';

describe('hasPlaybackIntentChanged', () => {
    it('ignores room updates that only replace the active video object', () => {
        expect(
            hasPlaybackIntentChanged(
                { roomId: 'room-1', videoId: 'video-1', isTikTok: false, isPlaying: true },
                { roomId: 'room-1', videoId: 'video-1', isTikTok: false, isPlaying: true },
            ),
        ).toBe(false);
    });

    it('detects changes that require a playback intent sync', () => {
        const previous = {
            roomId: 'room-1',
            videoId: 'video-1',
            isTikTok: false,
            isPlaying: true,
        };

        expect(hasPlaybackIntentChanged(previous, { ...previous, videoId: 'video-2' })).toBe(true);
        expect(hasPlaybackIntentChanged(previous, { ...previous, isPlaying: false })).toBe(true);
        expect(hasPlaybackIntentChanged(previous, { ...previous, roomId: 'room-2' })).toBe(true);
        expect(hasPlaybackIntentChanged(previous, { ...previous, isTikTok: true })).toBe(true);
    });
});
