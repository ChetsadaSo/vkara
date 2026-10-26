import { describe, expect, it } from 'vitest';

import { wsClientMessageSchema } from '@vkara/validators/ws/client-message';
import type { ClientMessage } from '@vkara/validators/ws/client-message';
import { validateSingingScoreUpdate } from '@/modules/room/singing-score-events';

const base = {
    id: 'score-message-1',
    timestamp: 1,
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
                },
            ),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(
                {
                    ...parseUpdate({ status: 'error', result: undefined, error: 'microphone_denied' }),
                    error: undefined,
                } as Extract<ClientMessage, { type: 'publishSingingScore' }>,
                { isTvConnection: true, activeVideoId: 'video-123' },
            ),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(
                parseUpdate({
                    status: 'error',
                    result: undefined,
                    error: 'microphone_denied',
                }),
                { isTvConnection: true, activeVideoId: 'video-123' },
            ),
        ).toBe(true);
    });

    it('rejects remote and stale-song publishers', () => {
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: false,
                activeVideoId: 'video-123',
            }),
        ).toBe(false);
        expect(
            validateSingingScoreUpdate(parseUpdate(), {
                isTvConnection: true,
                activeVideoId: 'video-456',
            }),
        ).toBe(false);
    });

    it('accepts an idle update without an active song so a TV can clear stale state', () => {
        expect(
            validateSingingScoreUpdate(
                parseUpdate({ status: 'idle', result: undefined }),
                { isTvConnection: true, activeVideoId: null },
            ),
        ).toBe(true);
    });
});
