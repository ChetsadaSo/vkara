import { describe, expect, it } from 'vitest';

import { parseReferenceMelody, scoreSinging } from '../src';

const reference = {
    version: 1,
    id: 'demo-reference',
    videoId: 'demo123',
    durationMs: 2_000,
    source: 'rights-confirmed-manual',
    rightsConfirmed: true,
    notes: [
        { startMs: 500, endMs: 1_000, midi: 60 },
        { startMs: 1_000, endMs: 1_500, midi: 62 },
    ],
};

describe('reference melody parsing', () => {
    it('accepts bounded rights-confirmed note data', () => {
        expect(parseReferenceMelody(reference)).toEqual(reference);
    });

    it('rejects invalid note ranges, pitch values, and unconfirmed sources', () => {
        expect(
            parseReferenceMelody({
                ...reference,
                rightsConfirmed: false,
            }),
        ).toBeNull();
        expect(
            parseReferenceMelody({
                ...reference,
                notes: [{ startMs: 900, endMs: 800, midi: 60 }],
            }),
        ).toBeNull();
        expect(
            parseReferenceMelody({
                ...reference,
                notes: [{ startMs: 0, endMs: 500, midi: 128 }],
            }),
        ).toBeNull();
    });
});

describe('scoreSinging', () => {
    it('gives a perfect score for exact pitch and onset timing', () => {
        const parsed = parseReferenceMelody(reference);
        expect(parsed).not.toBeNull();

        const result = scoreSinging(parsed!, [
            { atMs: 500, frequencyHz: 261.625565, confidence: 1 },
            { atMs: 750, frequencyHz: 261.625565, confidence: 1 },
            { atMs: 1_000, frequencyHz: 293.664768, confidence: 1 },
            { atMs: 1_250, frequencyHz: 293.664768, confidence: 1 },
        ]);

        expect(result).toMatchObject({
            overall: 100,
            pitchAccuracy: 100,
            timingAccuracy: 100,
            matchedNotes: 2,
            totalNotes: 2,
            durationMs: 2_000,
        });
    });

    it('reduces timing accuracy when a note starts late', () => {
        const parsed = parseReferenceMelody(reference);
        const result = scoreSinging(parsed!, [
            { atMs: 750, frequencyHz: 261.625565, confidence: 1 },
            { atMs: 1_250, frequencyHz: 293.664768, confidence: 1 },
        ]);

        expect(result.timingAccuracy).toBeLessThan(100);
        expect(result.pitchAccuracy).toBe(100);
    });

    it('compensates a configured local microphone latency', () => {
        const parsed = parseReferenceMelody(reference);
        const result = scoreSinging(
            parsed!,
            [
                { atMs: 650, frequencyHz: 261.625565, confidence: 1 },
                { atMs: 1_150, frequencyHz: 293.664768, confidence: 1 },
            ],
            { latencyMs: 150 },
        );

        expect(result.timingAccuracy).toBe(100);
        expect(result.overall).toBe(100);
    });

    it('scores missing notes as zero without throwing', () => {
        const parsed = parseReferenceMelody(reference);
        const result = scoreSinging(parsed!, [
            { atMs: 500, frequencyHz: 0, confidence: 0 },
        ]);

        expect(result.matchedNotes).toBe(0);
        expect(result.overall).toBe(0);
        expect(Number.isFinite(result.overall)).toBe(true);
    });

    it('ignores malformed samples and always returns finite rounded values', () => {
        const parsed = parseReferenceMelody(reference);
        const result = scoreSinging(parsed!, [
            { atMs: Number.NaN, frequencyHz: Number.POSITIVE_INFINITY, confidence: 1 },
            { atMs: 500, frequencyHz: 261.625565, confidence: 0.1 },
        ]);

        expect(result).toEqual({
            overall: 0,
            pitchAccuracy: 0,
            timingAccuracy: 0,
            matchedNotes: 0,
            totalNotes: 2,
            durationMs: 2_000,
        });
    });
});
