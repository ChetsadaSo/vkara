import type { KaraokeQueueItem } from '@vkara/room';

/** Preserves queue items added while advance was resolving embeddability. */
export function mergeQueueAfterAdvance<T extends KaraokeQueueItem>(
    snapshotQueue: T[],
    remainingQueue: T[],
    currentQueue: T[],
): T[] {
    const snapshotIds = new Set(snapshotQueue.map(queueItemIdentity));
    const concurrentAdds = currentQueue.filter((video) => !snapshotIds.has(queueItemIdentity(video)));
    return [...remainingQueue, ...concurrentAdds];
}

function queueItemIdentity(item: KaraokeQueueItem): string {
    return item.queueItemId?.trim() || item.id;
}
