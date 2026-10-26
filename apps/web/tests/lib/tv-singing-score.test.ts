import { describe, expect, it } from 'vitest';

import type { SingingScore } from '@vkara/singing-score';
import type { SingingScoreUpdate } from '@vkara/room';
import type { SingingScoreStatus } from '@/hooks/use-singing-score';
import {
    canStartTvSingingScore,
    shouldDiscardTvSingingScoreSession,
    shouldAcceptSingingScoreUpdate,
    toSingingScoreSummary,
} from '@/lib/tv-singing-score';

const score: SingingScore = {
    mode: 'reference',
    overall: 82,
    pitchAccuracy: 88,
    timingAccuracy: 76,
    matchedNotes: 12,
    totalNotes: 16,
    durationMs: 180_000,
    coveredDurationMs: 120_000,
};

function canStart(overrides: Partial<{
    featureEnabled: boolean;
    isTvClient: boolean;
    playingVideoId: string | null;
    durationMs: number;
    status: SingingScoreStatus;
}> = {}) {
    return canStartTvSingingScore({
        featureEnabled: true,
        isTvClient: true,
        playingVideoId: 'video-123',
        durationMs: 180_000,
        status: 'idle',
        ...overrides,
    });
}

describe('TV singing score helpers', () => {
    it('allows a score session only on an enabled TV with a playable song', () => {
        expect(canStart()).toBe(true);
        expect(canStart({ isTvClient: false })).toBe(false);
        expect(canStart({ featureEnabled: false })).toBe(false);
        expect(canStart({ playingVideoId: null })).toBe(false);
        expect(canStart({ durationMs: 0 })).toBe(false);
    });

    it('does not start another microphone session while one is active', () => {
        expect(canStart({ status: 'starting' })).toBe(false);
        expect(canStart({ status: 'recording' })).toBe(false);
        expect(canStart({ status: 'completed' })).toBe(true);
        expect(canStart({ status: 'error' })).toBe(true);
    });

    it('normalizes a score result to finite bounded transport values', () => {
        expect(toSingingScoreSummary(score)).toEqual(score);
        expect(
            toSingingScoreSummary({
                ...score,
                overall: Number.POSITIVE_INFINITY,
                pitchAccuracy: -10,
                timingAccuracy: 120,
                matchedNotes: 999,
                totalNotes: 2,
                durationMs: 1_000,
                coveredDurationMs: 2_000,
            }),
        ).toBeNull();
    });

    it('marks an active score session for discard when the song changes', () => {
        expect(shouldDiscardTvSingingScoreSession('video-123', 'video-456')).toBe(true);
        expect(shouldDiscardTvSingingScoreSession('video-123', 'video-123')).toBe(false);
        expect(shouldDiscardTvSingingScoreSession('video-123', 'video-123', 0, 1)).toBe(true);
        expect(shouldDiscardTvSingingScoreSession(null, 'video-456')).toBe(false);
    });

    it('accepts only score events for the active video', () => {
        const current: SingingScoreUpdate = {
            videoId: 'video-123',
            playbackRevision: 0,
            status: 'completed',
            result: toSingingScoreSummary(score)!,
        };
        expect(shouldAcceptSingingScoreUpdate(current, 'video-123')).toBe(true);
        expect(shouldAcceptSingingScoreUpdate(current, 'video-456')).toBe(false);
        expect(shouldAcceptSingingScoreUpdate(current, null)).toBe(false);
        expect(shouldAcceptSingingScoreUpdate(current, 'video-123', 1)).toBe(false);
        expect(shouldAcceptSingingScoreUpdate(current, 'video-123', 0)).toBe(true);
    });

    it('allows an idle update to clear score state after the room has no song', () => {
        const idle: SingingScoreUpdate = {
            videoId: 'video-123',
            playbackRevision: 0,
            status: 'idle',
        };
        expect(shouldAcceptSingingScoreUpdate(idle, null)).toBe(true);
        expect(shouldAcceptSingingScoreUpdate(idle, 'video-456')).toBe(false);
    });
});
