import { createQueueItem } from '@vkara/room';
import { createTestRoom } from '@vkara/room/test-fixtures';
import { describe, expect, it } from 'vitest';

import {
    canManageQueue,
    canRemoveQueueItem,
    resolveQueueItemIndex,
} from '@/modules/room/queue-permissions';

function room() {
    return createTestRoom({
        participants: {
            host: {
                deviceId: 'host',
                displayName: 'Host',
                role: 'host',
                joinedAt: 1,
                lastSeen: 1,
                connectionIds: ['ws-host'],
                isTvConnection: false,
                isAgent: false,
            },
            member: {
                deviceId: 'member',
                displayName: 'Member',
                role: 'member',
                joinedAt: 2,
                lastSeen: 2,
                connectionIds: ['ws-member'],
                isTvConnection: false,
                isAgent: false,
            },
        },
        hostDeviceId: 'host',
    });
}

describe('queue permissions', () => {
    it('allows hosts to manage global queue operations only', () => {
        expect(canManageQueue(room(), 'host')).toBe(true);
        expect(canManageQueue(room(), 'member')).toBe(false);
        expect(canManageQueue(room(), 'missing')).toBe(false);
    });

    it('lets an item owner remove their own item but not another singer item', () => {
        const item = createQueueItem(
            {
                id: 'song',
                title: 'song',
                duration: 1,
                duration_formatted: '0:01',
                type: 'video',
                uploadedAt: '',
                url: 'https://example.com/song',
                views: 0,
                channels: [{ name: 'Channel', verified: false }],
                thumbnails: [],
            },
            { singerDeviceId: 'member', singerName: 'Member' },
        );

        expect(canRemoveQueueItem(item, 'member', false)).toBe(true);
        expect(canRemoveQueueItem(item, 'other', false)).toBe(false);
        expect(canRemoveQueueItem(item, 'host', true)).toBe(true);
    });

    it('resolves queue item id before the legacy video id', () => {
        const first = createQueueItem(
            {
                id: 'same-video',
                title: 'first',
                duration: 1,
                duration_formatted: '0:01',
                type: 'video',
                uploadedAt: '',
                url: 'https://example.com/first',
                views: 0,
                channels: [{ name: 'Channel', verified: false }],
                thumbnails: [],
            },
            { queueItemId: 'item-1', singerDeviceId: 'a' },
        );
        const second = createQueueItem(
            { ...first, title: 'second' },
            { queueItemId: 'item-2', singerDeviceId: 'b' },
        );

        expect(resolveQueueItemIndex([first, second], { queueItemId: 'item-2', videoId: 'same-video' })).toBe(1);
        expect(resolveQueueItemIndex([first, second], { videoId: 'same-video' })).toBe(0);
        expect(resolveQueueItemIndex([first, second], { queueItemId: 'missing' })).toBe(-1);
    });
});
