import { describe, expect, it } from 'vitest';

import { queueItemInputSchema } from '../src/youtube/queue-item';
import { tvRoomRestoreSchema, wsClientMessageSchema } from '../src/ws/client-message';

const base = { id: 'queue-message-1', timestamp: 1_700_000_000_000 };

function video() {
    return {
        id: 'dQw4w9WgXcQ',
        duration: 180,
        duration_formatted: '3:00',
        title: 'Test Song',
        type: 'video',
        uploadedAt: '1 day ago',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        views: 1000,
        channels: [{ name: 'Artist', verified: false }],
        thumbnails: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg' }],
    };
}

function accepts(payload: unknown): boolean {
    return wsClientMessageSchema.safeParse(payload).success;
}

describe('queue item schema', () => {
    it('accepts legacy video entries and bounded queue metadata', () => {
        expect(queueItemInputSchema.safeParse(video()).success).toBe(true);
        expect(
            queueItemInputSchema.safeParse({
                ...video(),
                queueItemId: 'item-1',
                singerName: '  Alice  ',
                singerDeviceId: 'device-1',
                priority: true,
            }).success,
        ).toBe(true);
    });

    it('rejects overlong singer metadata and queue item ids', () => {
        expect(
            queueItemInputSchema.safeParse({ ...video(), singerName: 'x'.repeat(41) }).success,
        ).toBe(false);
        expect(
            queueItemInputSchema.safeParse({
                ...video(),
                singerDeviceId: 'x'.repeat(129),
            }).success,
        ).toBe(false);
        expect(
            queueItemInputSchema.safeParse({
                ...video(),
                queueItemId: 'x'.repeat(129),
            }).success,
        ).toBe(false);
    });
});

describe('queue WebSocket messages', () => {
    it('accepts an expected current video guard for idempotent next requests', () => {
        expect(
            accepts({
                ...base,
                type: 'nextVideo',
                expectedPlayingVideoId: 'current-video',
            }),
        ).toBe(true);
    });

    it('preserves an expected current video guard for idempotent finished requests', () => {
        const result = wsClientMessageSchema.safeParse({
            ...base,
            type: 'videoFinished',
            expectedPlayingVideoId: 'current-video',
        });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data).toMatchObject({
                type: 'videoFinished',
                expectedPlayingVideoId: 'current-video',
            });
        }
    });

    it('accepts singer names and both new and legacy queue references', () => {
        expect(
            accepts({ ...base, type: 'addVideo', video: video(), singerName: 'Alice' }),
        ).toBe(true);
        expect(
            accepts({
                ...base,
                type: 'playNow',
                video: video(),
                singerName: 'Alice',
            }),
        ).toBe(true);
        expect(
            accepts({ ...base, type: 'removeVideoFromQueue', queueItemId: 'item-1' }),
        ).toBe(true);
        expect(
            accepts({ ...base, type: 'removeVideoFromQueue', videoId: 'dQw4w9WgXcQ' }),
        ).toBe(true);
        expect(
            accepts({ ...base, type: 'moveToTop', queueItemId: 'item-1' }),
        ).toBe(true);
        expect(
            accepts({ ...base, type: 'moveToTop', videoId: 'dQw4w9WgXcQ' }),
        ).toBe(true);
    });

    it('requires a queue reference for remove and move messages', () => {
        expect(accepts({ ...base, type: 'removeVideoFromQueue' })).toBe(false);
        expect(accepts({ ...base, type: 'moveToTop' })).toBe(false);
        expect(
            accepts({
                ...base,
                type: 'moveQueueItem',
                toIndex: 1,
            }),
        ).toBe(false);
    });

    it('validates explicit reorder and queue mode messages', () => {
        expect(
            accepts({
                ...base,
                type: 'moveQueueItem',
                queueItemId: 'item-1',
                toIndex: 0,
            }),
        ).toBe(true);
        expect(
            accepts({
                ...base,
                type: 'reorderQueue',
                queueItemIds: ['item-1', 'item-2'],
            }),
        ).toBe(true);
        expect(accepts({ ...base, type: 'setQueueMode', mode: 'fair' })).toBe(true);
        expect(accepts({ ...base, type: 'setQueueMode', mode: 'fifo' })).toBe(true);
        expect(accepts({ ...base, type: 'setCarMode', enabled: true })).toBe(true);

        expect(
            accepts({ ...base, type: 'reorderQueue', queueItemIds: ['item-1', 'item-1'] }),
        ).toBe(false);
        expect(
            accepts({ ...base, type: 'reorderQueue', queueItemIds: Array(201).fill('item') }),
        ).toBe(false);
        expect(accepts({ ...base, type: 'setQueueMode', mode: 'round-robin' })).toBe(false);
    });
});

describe('tvRoomRestoreSchema', () => {
    it('accepts legacy queue videos and new queue metadata', () => {
        const result = tvRoomRestoreSchema.safeParse({
            videoQueue: [
                video(),
                { ...video(), queueItemId: 'item-2', singerName: 'Bob', priority: true },
            ],
            playingNow: { ...video(), queueItemId: 'item-now', singerName: 'Alice' },
            queueMode: 'fair',
            isPlaying: true,
            currentTime: 12,
            volume: 80,
            showQRInPlayer: true,
            carMode: true,
            captionsEnabled: false,
            captionsLanguage: 'th',
            captionTracks: [],
            captionTracksVideoId: null,
            tiktokPhotoIndex: 0,
            tiktokPhotoMaxIndex: 0,
        });

        expect(result.success).toBe(true);
    });
});
