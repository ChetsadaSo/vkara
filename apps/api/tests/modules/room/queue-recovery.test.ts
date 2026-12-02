import { createQueueItem } from '@vkara/room';
import { createTestRoom } from '@vkara/room/test-fixtures';
import type { YouTubeVideo } from '@vkara/youtube';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { roomState, publishToRoom } = vi.hoisted(() => ({
    roomState: {
        current: {} as ReturnType<typeof createTestRoom>,
    },
    publishToRoom: vi.fn(),
}));

vi.mock('@/utils/room-store', () => ({
    requireRoom: vi.fn(async () => roomState.current),
    mutateRoom: vi.fn(async (_roomId: string, mutator: (room: typeof roomState.current) => void) => {
        mutator(roomState.current);
        return roomState.current;
    }),
}));

vi.mock('@/modules/youtube/resolve-embeddable-queue', () => ({
    resolveNextEmbeddableFromQueue: vi.fn(async (_redis: unknown, queue: YouTubeVideo[]) => ({
        video: queue[0] ?? null,
        remainingQueue: queue.slice(1),
        skippedCount: 0,
    })),
}));

vi.mock('@/modules/youtube/resolve-embed-playability', () => ({
    checkEmbeddable: vi.fn(async () => true),
}));

vi.mock('@/modules/room/room-broadcast', () => ({ publishToRoom }));
vi.mock('@/redis', () => ({ redis: {} }));

import { nextVideoInRoom } from '@/modules/room/room-commands';

function video(id: string): YouTubeVideo {
    return {
        id,
        title: id,
        duration: 180,
        duration_formatted: '3:00',
        type: 'video',
        uploadedAt: '',
        url: `https://www.youtube.com/watch?v=${id}`,
        views: 0,
        channels: [{ name: 'Channel', verified: false }],
        thumbnails: [{ url: `https://example.com/${id}.jpg`, width: 120, height: 90 }],
    };
}

describe('nextVideoInRoom queue recovery', () => {
    beforeEach(() => {
        roomState.current = createTestRoom({ id: '4821', queueMode: 'fair' });
        publishToRoom.mockClear();
    });

    it('advances Fair Queue in singer rounds and keeps metadata', async () => {
        roomState.current.playingNow = createQueueItem(video('current'), {
            queueItemId: 'item-current',
            singerDeviceId: 'host',
            singerName: 'Host',
        });
        roomState.current.videoQueue = [
            createQueueItem(video('a1'), {
                queueItemId: 'item-a1',
                singerDeviceId: 'a',
                singerName: 'Alice',
            }),
            createQueueItem(video('a2'), {
                queueItemId: 'item-a2',
                singerDeviceId: 'a',
                singerName: 'Alice',
            }),
            createQueueItem(video('b1'), {
                queueItemId: 'item-b1',
                singerDeviceId: 'b',
                singerName: 'Bob',
            }),
        ];

        await nextVideoInRoom('4821');
        expect(roomState.current.playingNow?.id).toBe('a1');
        expect(roomState.current.playingNow?.singerName).toBe('Alice');
        expect(roomState.current.videoQueue.map((item) => item.id)).toEqual(['b1', 'a2']);

        await nextVideoInRoom('4821');
        expect(roomState.current.playingNow?.id).toBe('b1');
        expect(roomState.current.videoQueue.map((item) => item.id)).toEqual(['a2']);

        await nextVideoInRoom('4821');
        expect(roomState.current.playingNow?.id).toBe('a2');
        expect(roomState.current.playingNow?.queueItemId).toBe('item-a2');
    });

    it('ignores a stale expected-current request after another host already advanced', async () => {
        roomState.current.playingNow = createQueueItem(video('current'), {
            queueItemId: 'item-current',
            singerDeviceId: 'host',
            singerName: 'Host',
        });
        roomState.current.videoQueue = [
            createQueueItem(video('next'), {
                queueItemId: 'item-next',
                singerDeviceId: 'guest',
                singerName: 'Guest',
            }),
        ];

        const expectedCurrent = (id: string) => ({
            archiveCurrent: true,
            expectedPlayingVideoId: id,
        });

        await nextVideoInRoom('4821', expectedCurrent('current'));
        await nextVideoInRoom('4821', expectedCurrent('current'));

        expect(roomState.current.playingNow?.id).toBe('next');
        expect(roomState.current.historyQueue.map((item) => item.id)).toEqual(['current']);
    });
});
