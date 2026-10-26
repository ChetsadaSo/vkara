import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestPersistedRoom } from '@vkara/room/test-fixtures';
import type { ServerMessage, SingingScoreUpdate } from '@vkara/room';

import { useYouTubeStore } from '@/store/youtubeStore';

const result = {
    mode: 'performance' as const,
    overall: 82,
    pitchAccuracy: 88,
    timingAccuracy: 76,
    matchedNotes: 0,
    totalNotes: 0,
    durationMs: 180_000,
    coveredDurationMs: 120_000,
};

function roomWithVideo(videoId: string) {
    return createTestPersistedRoom({
        playingNow: { id: videoId, duration: 180 } as never,
        playbackRevision: 0,
        isPlaying: true,
    });
}

function createMapStorage(): Storage {
    const map = new Map<string, string>();
    return {
        get length() {
            return map.size;
        },
        clear() {
            map.clear();
        },
        getItem(key: string) {
            return map.get(key) ?? null;
        },
        key(index: number) {
            return [...map.keys()][index] ?? null;
        },
        removeItem(key: string) {
            map.delete(key);
        },
        setItem(key: string, value: string) {
            map.set(key, value);
        },
    } as Storage;
}

function sendScoreUpdate(update: SingingScoreUpdate): void {
    useYouTubeStore
        .getState()
        .handleServerMessage(
            { type: 'singingScoreUpdated', ...update } as ServerMessage,
            undefined as never,
        );
}

beforeEach(() => {
    vi.stubGlobal('localStorage', createMapStorage());
});

afterEach(() => {
    useYouTubeStore.setState({ room: null, singingScoreUpdate: null, tvScoreCapability: null });
    vi.unstubAllGlobals();
});

describe('youtubeStore singing score state', () => {
    it('accepts a score event only when it matches the active video', () => {
        useYouTubeStore.setState({ room: roomWithVideo('video-123') });

        sendScoreUpdate({ videoId: 'video-123', playbackRevision: 0, status: 'completed', result });
        expect(useYouTubeStore.getState().singingScoreUpdate).toMatchObject({
            videoId: 'video-123',
            status: 'completed',
        });

        sendScoreUpdate({ videoId: 'video-456', playbackRevision: 0, status: 'completed', result });
        expect(useYouTubeStore.getState().singingScoreUpdate?.videoId).toBe('video-123');
    });

    it('clears a result when room playback advances to another video', () => {
        useYouTubeStore.setState({ room: roomWithVideo('video-123') });
        sendScoreUpdate({ videoId: 'video-123', playbackRevision: 0, status: 'completed', result });

        useYouTubeStore.getState().handleServerMessage(
            {
                type: 'roomUpdate',
                room: roomWithVideo('video-456'),
            },
            undefined as never,
        );

        expect(useYouTubeStore.getState().singingScoreUpdate).toBeNull();
    });

    it('clears a recording event when the active song is paused', () => {
        useYouTubeStore.setState({ room: roomWithVideo('video-123') });
        sendScoreUpdate({ videoId: 'video-123', playbackRevision: 0, status: 'recording' });

        useYouTubeStore.getState().handleServerMessage(
            {
                type: 'roomUpdate',
                room: { ...roomWithVideo('video-123'), isPlaying: false },
            },
            undefined as never,
        );

        expect(useYouTubeStore.getState().singingScoreUpdate).toBeNull();
    });

    it('clears a result when the same video starts a new playback session', () => {
        useYouTubeStore.setState({ room: roomWithVideo('video-123') });
        sendScoreUpdate({ videoId: 'video-123', playbackRevision: 0, status: 'completed', result });

        useYouTubeStore.getState().handleServerMessage(
            {
                type: 'roomUpdate',
                room: { ...roomWithVideo('video-123'), playbackRevision: 1 },
            },
            undefined as never,
        );

        expect(useYouTubeStore.getState().singingScoreUpdate).toBeNull();
    });

    it('does not persist ephemeral score state', () => {
        useYouTubeStore.setState({
            room: roomWithVideo('video-123'),
            singingScoreUpdate: {
                videoId: 'video-123',
                playbackRevision: 0,
                status: 'completed',
                result,
            },
            tvScoreCapability: 'tv-capability',
        });

        const persistApi = (
            useYouTubeStore as unknown as {
                persist: {
                    getOptions: () => {
                        partialize: (state: ReturnType<typeof useYouTubeStore.getState>) => unknown;
                    };
                };
            }
        ).persist;
        const partial = persistApi.getOptions().partialize(useYouTubeStore.getState()) as Record<
            string,
            unknown
        >;

        expect('singingScoreUpdate' in partial).toBe(false);
        expect('tvScoreCapability' in partial).toBe(false);
    });
});
