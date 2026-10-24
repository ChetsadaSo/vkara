import type { KaraokeQueueItem } from '@vkara/room';

export type QueueItemReference = {
    queueItemId?: string;
    videoId?: string;
};

export type RoomQueueSlice = {
    playingNow?: KaraokeQueueItem | null;
    videoQueue: KaraokeQueueItem[];
} | null;

/** Prefer queue identity for mutations while retaining legacy video-ID clients. */
export function queueReferenceFor(video: KaraokeQueueItem): QueueItemReference {
    const queueItemId = video.queueItemId?.trim();
    return queueItemId ? { queueItemId } : { videoId: video.id };
}

/** Mirrors server `isVideoAlreadyInRoom` — cheap client guard before WS round-trip. */
export function isVideoInRoom(room: RoomQueueSlice, videoId: string): boolean {
    if (!room) return false;
    return room.playingNow?.id === videoId || room.videoQueue.some((v) => v.id === videoId);
}

export function isCurrentlyPlaying(room: RoomQueueSlice, videoId: string): boolean {
    return room?.playingNow?.id === videoId;
}
