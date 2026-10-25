'use client';

import { useEffect, useRef } from 'react';

import { useUserDataStore } from '@/store/userDataStore';
import { useYouTubeStore } from '@/store/youtubeStore';

/** Hydrates local-first guest data and records actual room playback for this device. */
export function UserDataSync() {
    const hydrate = useUserDataStore((state) => state.hydrate);
    const recordPlay = useUserDataStore((state) => state.recordPlay);
    const lastPlayingIdRef = useRef<string | null>(null);

    useEffect(() => {
        void hydrate();
    }, [hydrate]);

    useEffect(() => {
        const unsubscribe = useYouTubeStore.subscribe((next, previous) => {
            const nextVideo = next.room?.playingNow;
            const previousId = previous.room?.playingNow?.id ?? null;
            if (
                !nextVideo ||
                nextVideo.id === previousId ||
                nextVideo.id === lastPlayingIdRef.current
            ) {
                return;
            }
            lastPlayingIdRef.current = nextVideo.id;
            recordPlay(nextVideo, next.room?.id, nextVideo.queueItemId);
        });

        const current = useYouTubeStore.getState();
        if (current.room?.playingNow && current.room.playingNow.id !== lastPlayingIdRef.current) {
            lastPlayingIdRef.current = current.room.playingNow.id;
            recordPlay(
                current.room.playingNow,
                current.room.id,
                current.room.playingNow.queueItemId,
            );
        }

        return unsubscribe;
    }, [recordPlay]);

    return null;
}
