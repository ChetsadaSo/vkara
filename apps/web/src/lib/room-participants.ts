import type { Participant } from '@vkara/room';

/**
 * The server keeps recently disconnected devices so they can reconnect to a
 * room. They are useful to the room policy, but showing every one of those
 * records makes a mobile room list look like a device was added repeatedly.
 *
 * Keep every live device distinct (even when two devices share the same model
 * name) and retain the current host as the one offline exception.
 */
export function selectVisibleParticipants(
    participants: Record<string, Participant> | undefined,
    hostDeviceId?: string,
): Participant[] {
    if (!participants) return [];

    return Object.values(participants).filter(
        (participant) =>
            participant.connectionIds.length > 0 || participant.deviceId === hostDeviceId,
    );
}
