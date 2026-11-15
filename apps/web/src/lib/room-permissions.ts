import type { Room } from '@vkara/room';

type RoomHostState = Pick<Room, 'hostDeviceId' | 'participants'>;

/** Shared client-side visibility guard for controls reserved for room hosts. */
export function isRoomHost(
    room: RoomHostState | null | undefined,
    deviceId: string | null | undefined,
): boolean {
    if (!room || !deviceId) return false;
    return room.hostDeviceId === deviceId || room.participants[deviceId]?.role === 'host';
}
