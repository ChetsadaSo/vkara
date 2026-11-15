import { describe, expect, it } from 'vitest';
import type { Participant } from '@vkara/room';

import { selectVisibleParticipants } from '@/lib/room-participants';

function participant(deviceId: string, overrides: Partial<Participant> = {}): Participant {
    return {
        deviceId,
        displayName: deviceId,
        role: 'member',
        joinedAt: 1,
        lastSeen: 1,
        connectionIds: [],
        isTvConnection: false,
        isAgent: false,
        ...overrides,
    };
}

describe('selectVisibleParticipants', () => {
    it('hides offline session records but keeps the current host', () => {
        const visible = selectVisibleParticipants(
            {
                host: participant('host'),
                online: participant('online', { connectionIds: ['ws-online'] }),
                stale: participant('stale'),
            },
            'host',
        );

        expect(visible.map((item) => item.deviceId)).toEqual(['host', 'online']);
    });

    it('does not merge two online devices that share a display name', () => {
        const visible = selectVisibleParticipants({
            phoneA: participant('phoneA', {
                displayName: 'V2319',
                connectionIds: ['ws-a'],
            }),
            phoneB: participant('phoneB', {
                displayName: 'V2319',
                connectionIds: ['ws-b'],
            }),
        });

        expect(visible.map((item) => item.deviceId)).toEqual(['phoneA', 'phoneB']);
    });
});
