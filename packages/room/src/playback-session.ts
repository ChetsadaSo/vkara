import type { Room } from './websocket';

/** Advance the server-owned session identity for a new/restarted playback. */
export function bumpPlaybackRevision(room: Pick<Room, 'playbackRevision'>): void {
    const current =
        Number.isSafeInteger(room.playbackRevision) && room.playbackRevision >= 0
            ? room.playbackRevision
            : 0;
    room.playbackRevision = current >= Number.MAX_SAFE_INTEGER ? 0 : current + 1;
}
