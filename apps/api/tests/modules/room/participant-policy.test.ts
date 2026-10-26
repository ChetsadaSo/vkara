import { createTestRoom } from '@vkara/room/test-fixtures';
import { describe, expect, it } from 'vitest';

import { canRejoinAsTv } from '@/modules/room/participant-policy';

describe('canRejoinAsTv', () => {
    it('allows only a device already assigned the TV role', () => {
        const room = createTestRoom({
            participants: {
                tv: {
                    deviceId: 'tv',
                    displayName: 'TV',
                    role: 'host',
                    joinedAt: 1,
                    lastSeen: 1,
                    connectionIds: [],
                    isTvConnection: true,
                    isAgent: false,
                },
                remote: {
                    deviceId: 'remote',
                    displayName: 'Remote',
                    role: 'member',
                    joinedAt: 2,
                    lastSeen: 2,
                    connectionIds: [],
                    isTvConnection: false,
                    isAgent: false,
                },
            },
        });

        expect(canRejoinAsTv(room, 'tv')).toBe(true);
        expect(canRejoinAsTv(room, 'remote')).toBe(false);
        expect(canRejoinAsTv(room, 'new-device')).toBe(false);
    });
});
