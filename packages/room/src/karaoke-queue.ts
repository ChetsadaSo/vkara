import type { YouTubeVideo } from '@vkara/youtube';

export const MAX_QUEUE_ITEM_ID_LENGTH = 128;
export const MAX_SINGER_NAME_LENGTH = 40;
export const MAX_SINGER_DEVICE_ID_LENGTH = 128;

export type QueueMode = 'fifo' | 'fair';

/** Flat queue metadata kept alongside the existing YouTubeVideo fields. */
export type KaraokeQueueItem = YouTubeVideo & {
    /** Optional only at raw/legacy boundaries; normalized room state always has it. */
    queueItemId?: string;
    /** Optional only at raw/legacy boundaries; normalized room state always has it. */
    singerName?: string;
    /** Optional only at raw/legacy boundaries; normalized room state always has it. */
    singerDeviceId?: string;
    /** Priority items are played before ordinary Fair Queue rounds. */
    priority?: boolean;
};

export type NormalizedKaraokeQueueItem = YouTubeVideo & {
    queueItemId: string;
    singerName: string;
    singerDeviceId: string;
    priority: boolean;
};

export type QueueItemMetadata = {
    queueItemId?: string;
    singerName?: string;
    singerDeviceId?: string;
    priority?: boolean;
};

function trimBounded(value: string | undefined, maxLength: number): string | undefined {
    const trimmed = value?.trim();
    return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

function createQueueItemId(): string {
    const randomUuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
        ?.randomUUID?.();
    return randomUuid || `queue-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function legacyQueueItemId(roomId: string, scope: string, index: number, videoId: string): string {
    return `legacy:${roomId}:${scope}:${index}:${videoId}`.slice(0, MAX_QUEUE_ITEM_ID_LENGTH);
}

function normalizeQueueItemMetadata(
    roomId: string,
    scope: string,
    index: number,
    video: KaraokeQueueItem,
    metadata: QueueItemMetadata = {},
): NormalizedKaraokeQueueItem {
    const queueItemId =
        trimBounded(metadata.queueItemId ?? video.queueItemId, MAX_QUEUE_ITEM_ID_LENGTH) ??
        legacyQueueItemId(roomId, scope, index, video.id);
    const singerName =
        trimBounded(metadata.singerName ?? video.singerName, MAX_SINGER_NAME_LENGTH) ?? 'Guest';
    const singerDeviceId =
        trimBounded(
            metadata.singerDeviceId ?? video.singerDeviceId,
            MAX_SINGER_DEVICE_ID_LENGTH,
        ) ?? `legacy:${roomId}`;

    return {
        ...video,
        queueItemId,
        singerName,
        singerDeviceId,
        priority: Boolean(metadata.priority ?? video.priority),
    };
}

/** Create a server-side queue item while preserving the existing video payload shape. */
export function createQueueItem(
    video: YouTubeVideo | KaraokeQueueItem,
    metadata: QueueItemMetadata = {},
): NormalizedKaraokeQueueItem {
    return normalizeQueueItemMetadata('', 'runtime', 0, video, {
        ...metadata,
        queueItemId: metadata.queueItemId ?? createQueueItemId(),
        singerName: metadata.singerName,
        singerDeviceId: metadata.singerDeviceId,
    });
}

/** Normalize one persisted/restore entry, assigning deterministic IDs to legacy data. */
export function normalizeQueueItem(
    raw: KaraokeQueueItem,
    roomId: string,
    scope: string,
    index: number,
): NormalizedKaraokeQueueItem {
    return normalizeQueueItemMetadata(roomId, scope, index, raw);
}

export function normalizeQueueItems(
    raw: KaraokeQueueItem[],
    roomId: string,
    scope: string,
): NormalizedKaraokeQueueItem[] {
    return raw.map((item, index) => normalizeQueueItem(item, roomId, scope, index));
}

/** Use queue-item identity when available; video ID is only the legacy fallback. */
export function queueItemIdOf(item: KaraokeQueueItem): string {
    return item.queueItemId?.trim() || item.id;
}

/**
 * Return the next playback order without mutating the persisted queue.
 * Fair mode rotates singer groups in first-appearance order and preserves each group.
 */
export function orderQueueForPlayback(
    queue: KaraokeQueueItem[],
    mode: QueueMode = 'fifo',
): NormalizedKaraokeQueueItem[] {
    const normalized = queue as NormalizedKaraokeQueueItem[];
    if (mode !== 'fair') {
        return [...normalized];
    }

    const priority = normalized.filter((item) => item.priority);
    const groups = new Map<string, NormalizedKaraokeQueueItem[]>();
    for (const item of normalized) {
        if (item.priority) continue;
        const singerKey = item.singerDeviceId || item.singerName || item.id;
        const group = groups.get(singerKey);
        if (group) {
            group.push(item);
        } else {
            groups.set(singerKey, [item]);
        }
    }

    const fairItems = [...priority];
    while (groups.size > 0) {
        for (const [singerKey, singerQueue] of groups) {
            const next = singerQueue.shift();
            if (next) fairItems.push(next);
            if (singerQueue.length === 0) groups.delete(singerKey);
        }
    }

    return fairItems;
}

/** Shuffle Fair Queue singer groups while preserving each singer's song order. */
export function shuffleFairQueue(
    queue: KaraokeQueueItem[],
    random: () => number = Math.random,
): KaraokeQueueItem[] {
    const priority = queue.filter((item) => item.priority);
    const groups = new Map<string, KaraokeQueueItem[]>();
    for (const item of queue) {
        if (item.priority) continue;
        const singerKey = item.singerDeviceId || item.singerName || item.id;
        const group = groups.get(singerKey);
        if (group) {
            group.push(item);
        } else {
            groups.set(singerKey, [item]);
        }
    }

    const shuffledGroups = [...groups.values()];
    for (let index = shuffledGroups.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(random() * (index + 1));
        [shuffledGroups[index], shuffledGroups[swapIndex]] = [
            shuffledGroups[swapIndex]!,
            shuffledGroups[index]!,
        ];
    }

    return [...priority, ...shuffledGroups.flat()];
}
