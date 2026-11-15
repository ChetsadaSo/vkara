import type { Participant, Room } from '@vkara/room';

/**
 * Host assignment for a newly upserted participant.
 * Agents never become host — not even when the host slot is empty.
 */
export function assignHostOnJoin(
    room: Room,
    participant: Participant,
    opts: { isTvClient: boolean; isAgent?: boolean },
): void {
    if (opts.isAgent) {
        return;
    }

    if (!room.hostDeviceId || !room.participants[room.hostDeviceId]) {
        room.hostDeviceId = participant.deviceId;
        participant.role = 'host';
        return;
    }

    if (opts.isTvClient) {
        room.hostDeviceId = participant.deviceId;
        participant.role = 'host';
        return;
    }

    const hasRemoteCoHost = Object.values(room.participants).some(
        (p) =>
            p.role === 'host' &&
            !p.isTvConnection &&
            !p.isAgent &&
            p.deviceId !== room.hostDeviceId &&
            p.deviceId !== participant.deviceId,
    );
    if (!hasRemoteCoHost && !participant.isTvConnection && participant.role !== 'host') {
        participant.role = 'host';
    }
}
