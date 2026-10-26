import { describe, expect, it } from 'vitest';

import { wsClientMessageSchema } from '../src/ws/client-message';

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

describe('singing score WebSocket messages', () => {
    it('accepts a bounded completed performance result from the client schema', () => {
        const parsed = wsClientMessageSchema.safeParse({
            ...base,
            type: 'publishSingingScore',
            videoId: 'video-123',
            status: 'completed',
            result: performanceResult,
        });

        expect(parsed.success).toBe(true);
    });

    it('rejects raw audio fields instead of silently accepting them', () => {
        const parsed = wsClientMessageSchema.safeParse({
            ...base,
            type: 'publishSingingScore',
            videoId: 'video-123',
            status: 'completed',
            result: performanceResult,
            audio: 'base64 microphone recording',
        });

        expect(parsed.success).toBe(false);
    });

    it('rejects non-finite and out-of-range score values', () => {
        expect(
            wsClientMessageSchema.safeParse({
                ...base,
                type: 'publishSingingScore',
                videoId: 'video-123',
                status: 'completed',
                result: { ...performanceResult, overall: Number.NaN },
            }).success,
        ).toBe(false);

        expect(
            wsClientMessageSchema.safeParse({
                ...base,
                type: 'publishSingingScore',
                videoId: 'video-123',
                status: 'completed',
                result: { ...performanceResult, overall: 101 },
            }).success,
        ).toBe(false);
    });

    it('rejects score payloads outside the bounded session limits', () => {
        expect(
            wsClientMessageSchema.safeParse({
                ...base,
                type: 'publishSingingScore',
                videoId: 'video-123',
                status: 'completed',
                result: { ...performanceResult, durationMs: 900_001 },
            }).success,
        ).toBe(false);

        expect(
            wsClientMessageSchema.safeParse({
                ...base,
                type: 'publishSingingScore',
                videoId: 'video-123',
                status: 'completed',
                result: {
                    ...performanceResult,
                    mode: 'reference',
                    matchedNotes: 2_001,
                    totalNotes: 2_001,
                },
            }).success,
        ).toBe(false);
    });

});
