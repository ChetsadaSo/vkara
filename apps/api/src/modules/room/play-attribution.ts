import type { VideoMetadataInput } from '@/persistence/user-data-repository';

export type PlayAttributionEvent = {
    identityId: string;
    roomId: string;
    queueItemId: string;
    video: VideoMetadataInput;
};

type PlayAttributionStore = {
    recordPlay: (
        identityId: string,
        video: VideoMetadataInput,
        roomId?: string | null,
        queueItemId?: string | null,
    ) => Promise<unknown>;
};

/**
 * Keep duplicate playback notifications from multiplying history while the DB
 * unique index provides the cross-process safety net.
 */
export function createPlayAttributionRecorder(store: PlayAttributionStore) {
    const recorded = new Set<string>();

    return {
        async record(event: PlayAttributionEvent): Promise<boolean> {
            const key = `${event.identityId}:${event.roomId}:${event.queueItemId}`;
            if (recorded.has(key)) {
                return false;
            }

            try {
                await store.recordPlay(
                    event.identityId,
                    event.video,
                    event.roomId,
                    event.queueItemId,
                );
                recorded.add(key);
                return true;
            } catch {
                return false;
            }
        },
    };
}
