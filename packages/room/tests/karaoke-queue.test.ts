import { describe, expect, it } from 'vitest';

import {
    createQueueItem,
    normalizeQueueItem,
    orderQueueForPlayback,
    shuffleFairQueue,
    type KaraokeQueueItem,
} from '../src/karaoke-queue';

function video(id: string): KaraokeQueueItem {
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

function item(
    id: string,
    singerDeviceId: string,
    options: { priority?: boolean; singerName?: string } = {},
) {
    return createQueueItem(video(id), {
        singerDeviceId,
        singerName: options.singerName ?? singerDeviceId,
        priority: options.priority,
        queueItemId: `item-${id}`,
    });
}

describe('queue item metadata', () => {
    it('preserves the video and creates bounded singer metadata', () => {
        const created = createQueueItem(video('song-1'), {
            singerDeviceId: `  ${'d'.repeat(140)}  `,
            singerName: `  ${'A'.repeat(60)}  `,
        });

        expect(created.id).toBe('song-1');
        expect(created.title).toBe('song-1');
        expect(created.queueItemId).toBeTruthy();
        expect(created.singerDeviceId).toHaveLength(128);
        expect(created.singerName).toHaveLength(40);
        expect(created.priority).toBe(false);
    });

    it('normalizes a legacy entry with a deterministic id and guest defaults', () => {
        const legacy = video('legacy-song');
        const first = normalizeQueueItem(legacy, '1234', 'queue', 2);
        const second = normalizeQueueItem(legacy, '1234', 'queue', 2);

        expect(first.queueItemId).toBe('legacy:1234:queue:2:legacy-song');
        expect(first.queueItemId).toBe(second.queueItemId);
        expect(first.singerName).toBe('Guest');
        expect(first.singerDeviceId).toBe('legacy:1234');
        expect(first.priority).toBe(false);
    });
});

describe('orderQueueForPlayback', () => {
    it('keeps FIFO order unchanged', () => {
        const queue = [item('a1', 'a'), item('b1', 'b'), item('a2', 'a')];

        expect(orderQueueForPlayback(queue, 'fifo').map((entry) => entry.id)).toEqual([
            'a1',
            'b1',
            'a2',
        ]);
    });

    it('rotates singers fairly while preserving each singer sequence', () => {
        const queue = [
            item('a1', 'a'),
            item('a2', 'a'),
            item('b1', 'b'),
            item('b2', 'b'),
        ];

        expect(orderQueueForPlayback(queue, 'fair').map((entry) => entry.id)).toEqual([
            'a1',
            'b1',
            'a2',
            'b2',
        ]);
    });

    it('keeps a single singer sequence and priority entries at the front', () => {
        const queue = [
            item('a1', 'a'),
            item('priority', 'b', { priority: true }),
            item('a2', 'a'),
            item('b1', 'b'),
        ];

        expect(orderQueueForPlayback(queue, 'fair').map((entry) => entry.id)).toEqual([
            'priority',
            'a1',
            'b1',
            'a2',
        ]);
    });

    it('does not mutate the stored queue', () => {
        const queue = [item('a1', 'a'), item('b1', 'b')];

        const ordered = orderQueueForPlayback(queue, 'fair');

        expect(ordered).not.toBe(queue);
        expect(queue.map((entry) => entry.id)).toEqual(['a1', 'b1']);
    });

    it('shuffles singer groups without changing each singer sequence', () => {
        const queue = [
            item('a1', 'a'),
            item('a2', 'a'),
            item('b1', 'b'),
            item('priority', 'c', { priority: true }),
            item('b2', 'b'),
        ];

        expect(shuffleFairQueue(queue, () => 0).map((entry) => entry.id)).toEqual([
            'priority',
            'b1',
            'b2',
            'a1',
            'a2',
        ]);
        expect(queue.map((entry) => entry.id)).toEqual(['a1', 'a2', 'b1', 'priority', 'b2']);
    });
});
