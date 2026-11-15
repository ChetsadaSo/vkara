import { describe, expect, it } from 'vitest';
import type { Room } from '@vkara/room';

import { isRoomHost } from '@/lib/room-permissions';

const room = {
    hostDeviceId: 'host',
    participants: Object.fromEntries(
        ['host', 'cohost', 'member'].map((deviceId) => [
            deviceId,
            {
                deviceId,
                displayName: deviceId,
                role: deviceId === 'cohost' ? 'host' : 'member',
                joinedAt: 1,
                lastSeen: 1,
                connectionIds: ['ws'],
                isTvConnection: false,
                isAgent: false,
            },
        ]),
    ),
} as Pick<Room, 'hostDeviceId' | 'participants'>;

describe('isRoomHost', () => {
    it('recognizes the primary host and co-host', () => {
        expect(isRoomHost(room, 'host')).toBe(true);
        expect(isRoomHost(room, 'cohost')).toBe(true);
    });

    it('does not grant host controls to a member or missing device', () => {
        expect(isRoomHost(room, 'member')).toBe(false);
        expect(isRoomHost(room, null)).toBe(false);
    });
});
