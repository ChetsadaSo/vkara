import { describe, expect, it } from 'vitest';

import { wsClientMessageSchema } from '@vkara/validators/ws/client-message';
import type { ClientMessage } from '@vkara/validators/ws/client-message';
import { validateSingingScoreUpdate } from '@/modules/room/singing-score-events';

const base = {
    id: 'score-message-1',
    timestamp: 1,
    playbackRevision: 0,
    tvScoreCapability: 'tv-capability',
};

const performanceResult = {
    mode: 'performance' as const,
    overall: 82,
    pitchAccuracy: 88,
    timingAccuracy: 76,
    matchedNotes: 0,
    totalNotes: 0,
    durationMs: 180_000,
    coveredDurationMs: 120_000,
};

function parseUpdate(
    overrides: Record<string, unknown> = {},
): Extract<ClientMessage, { type: 'publishSingingScore' }> {
    const parsed = wsClientMessageSchema.parse({
        ...base,
        type: 'publishSingingScore',
        videoId: 'video-123',
        status: 'completed',
        result: performanceResult,
        ...overrides,
    });
    if (parsed.type !== 'publishSingingScore') {
        throw new Error('Expected publishSingingScore message');
    }
    return parsed;
}

describe('validateSingingScoreUpdate', () => {
    it('accepts a completed result from the TV for the active video', () => {
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: true,
                activeVideoId: 'video-123',
                activeDurationMs: 180_000,
                activePlaybackRevision: 0,
                tvScoreCapability: 'tv-capability',
            }),
        ).toBe(true);
    });

    it('rejects result/error combinations that do not match the status', () => {
        expect(
            validateSingingScoreUpdate(
                {
                    ...parseUpdate(),
                    status: 'recording',
                } as Extract<ClientMessage, { type: 'publishSingingScore' }>,
                {
                    isTvConnection: true,
                    activeVideoId: 'video-123',
                    activeDurationMs: 180_000,
                    activePlaybackRevision: 0,
                    tvScoreCapability: 'tv-capability',
                },
            ),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(
                {
                    ...parseUpdate({ status: 'error', result: undefined, error: 'microphone_denied' }),
                    error: undefined,
                } as Extract<ClientMessage, { type: 'publishSingingScore' }>,
                {
                    isTvConnection: true,
                    activeVideoId: 'video-123',
                    activeDurationMs: 180_000,
                    activePlaybackRevision: 0,
                    tvScoreCapability: 'tv-capability',
                },
            ),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(
                parseUpdate({
                    status: 'error',
                    result: undefined,
                    error: 'microphone_denied',
                }),
                {
                    isTvConnection: true,
                    activeVideoId: 'video-123',
                    activeDurationMs: 180_000,
                    activePlaybackRevision: 0,
                    tvScoreCapability: 'tv-capability',
                },
            ),
        ).toBe(true);
    });

    it('rejects remote and stale-song publishers', () => {
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: false,
                activeVideoId: 'video-123',
                activeDurationMs: 180_000,
                activePlaybackRevision: 0,
                tvScoreCapability: null,
            }),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: true,
                activeVideoId: 'video-456',
                activeDurationMs: 180_000,
                activePlaybackRevision: 0,
                tvScoreCapability: 'tv-capability',
            }),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: true,
                activeVideoId: 'video-123',
                activeDurationMs: 180_000,
                activePlaybackRevision: 0,
                tvScoreCapability: 'another-tv-capability',
            }),
        ).toBe(false);
    });

    it('accepts an idle update without an active song so a TV can clear stale state', () => {
        expect(
            validateSingingScoreUpdate(
                parseUpdate({ status: 'idle', result: undefined }),
                {
                    isTvConnection: true,
                    activeVideoId: null,
                    activeDurationMs: null,
                    activePlaybackRevision: 0,
                    tvScoreCapability: 'tv-capability',
                },
            ),
        ).toBe(true);
    });

    it('rejects a completed result longer than the active video', () => {
        expect(
            validateSingingScoreUpdate(
                parseUpdate({
                    result: { ...performanceResult, durationMs: 180_001 },
                }),
                {
                    isTvConnection: true,
                    activeVideoId: 'video-123',
                    activeDurationMs: 180_000,
                    activePlaybackRevision: 0,
                    tvScoreCapability: 'tv-capability',
                },
            ),
        ).toBe(false);
    });

    it('rejects a score from an earlier playback session of the same video', () => {
        expect(
            validateSingingScoreUpdate(parseUpdate({ playbackRevision: 0 }), {
                isTvConnection: true,
                activeVideoId: 'video-123',
                activeDurationMs: 180_000,
                activePlaybackRevision: 1,
                tvScoreCapability: 'tv-capability',
            }),
        ).toBe(false);
    });
});
