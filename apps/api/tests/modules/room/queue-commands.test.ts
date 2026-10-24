import { createQueueItem } from '@vkara/room';
import { describe, expect, it } from 'vitest';

import { applyQueueItemMove, applyQueueReorder } from '@/modules/room/queue-permissions';

function item(id: string) {
    return createQueueItem(
        {
            id,
            title: id,
            duration: 1,
            duration_formatted: '0:01',
            type: 'video',
            uploadedAt: '',
            url: `https://example.com/${id}`,
            views: 0,
            channels: [{ name: 'Channel', verified: false }],
            thumbnails: [],
        },
        { queueItemId: `item-${id}`, singerDeviceId: id },
    );
}

describe('queue mutations', () => {
    it('moves an item by queue identity without changing its metadata', () => {
        const queue = [item('a'), item('b'), item('c')];
        const moved = applyQueueItemMove(queue, { queueItemId: 'item-c' }, 0);

        expect(moved?.map((entry) => entry.id)).toEqual(['c', 'a', 'b']);
        expect(moved?.[0]?.queueItemId).toBe('item-c');
        expect(queue.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    });

    it('rejects an invalid reorder without changing the queue', () => {
        const queue = [item('a'), item('b')];

        expect(applyQueueReorder(queue, ['item-a', 'missing'])).toBeNull();
        expect(queue.map((entry) => entry.id)).toEqual(['a', 'b']);
    });

    it('requires an exact queue item set for reorder', () => {
        const queue = [item('a'), item('b'), item('c')];

        expect(applyQueueReorder(queue, ['item-c', 'item-a', 'item-b'])?.map((entry) => entry.id)).toEqual([
            'c',
            'a',
            'b',
        ]);
        expect(applyQueueReorder(queue, ['item-a', 'item-a', 'item-b'])).toBeNull();
        expect(applyQueueReorder(queue, ['item-a', 'item-b'])).toBeNull();
    });
});
