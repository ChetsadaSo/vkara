import type { KaraokeQueueItem, Room } from '@vkara/room';

export type QueueActor = {
    deviceId: string;
    singerName: string;
};

export type QueueReference = {
    queueItemId?: string;
    videoId?: string;
};

export function canManageQueue(room: Pick<Room, 'participants' | 'hostDeviceId'>, deviceId: string): boolean {
    const participant = room.participants[deviceId];
    return Boolean(participant?.role === 'host' || room.hostDeviceId === deviceId);
}

export function canRemoveQueueItem(
    item: KaraokeQueueItem,
    deviceId: string,
    isHost: boolean,
): boolean {
    return isHost || item.singerDeviceId === deviceId;
}

export function resolveQueueItemIndex(
    queue: KaraokeQueueItem[],
    reference: QueueReference,
): number {
    if (reference.queueItemId) {
        return queue.findIndex((item) => item.queueItemId === reference.queueItemId);
    }
    if (reference.videoId) {
        return queue.findIndex((item) => item.id === reference.videoId);
    }
    return -1;
}

export function applyQueueItemMove(
    queue: KaraokeQueueItem[],
    reference: QueueReference,
    toIndex: number,
): KaraokeQueueItem[] | null {
    const currentIndex = resolveQueueItemIndex(queue, reference);
    if (currentIndex < 0) return null;

    const next = [...queue];
    const [item] = next.splice(currentIndex, 1);
    if (!item) return null;
    const boundedIndex = Math.min(Math.max(0, Math.floor(toIndex)), next.length);
    next.splice(boundedIndex, 0, item);
    return next;
}

export function applyQueueReorder(
    queue: KaraokeQueueItem[],
    queueItemIds: string[],
): KaraokeQueueItem[] | null {
    const currentIds = queue.map((item) => item.queueItemId || item.id);
    if (
        queueItemIds.length !== currentIds.length ||
        new Set(queueItemIds).size !== queueItemIds.length ||
        new Set(queueItemIds).size !== new Set(currentIds).size ||
        queueItemIds.some((id) => !currentIds.includes(id))
    ) {
        return null;
    }

    const byId = new Map(queue.map((item) => [item.queueItemId || item.id, item]));
    return queueItemIds.map((id) => byId.get(id)!).filter(Boolean);
}
