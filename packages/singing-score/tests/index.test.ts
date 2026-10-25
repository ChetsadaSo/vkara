import { describe, expect, it } from 'vitest';

import { parseReferenceMelody, scoreSinging, scoreVocalPerformance } from '../src';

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
            mode: 'reference',
            overall: 100,
            pitchAccuracy: 100,
            timingAccuracy: 100,
            matchedNotes: 2,
            totalNotes: 2,
            durationMs: 2_000,
            coveredDurationMs: 750,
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
        const result = scoreSinging(parsed!, [{ atMs: 500, frequencyHz: 0, confidence: 0 }]);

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
            mode: 'reference',
            overall: 0,
            pitchAccuracy: 0,
            timingAccuracy: 0,
            matchedNotes: 0,
            totalNotes: 2,
            durationMs: 2_000,
            coveredDurationMs: 0,
        });
    });
});

describe('scoreVocalPerformance', () => {
    it('returns a finite zero score for silence', () => {
        const result = scoreVocalPerformance([], 4_000);

        expect(result).toMatchObject({
            mode: 'performance',
            overall: 0,
            pitchAccuracy: 0,
            timingAccuracy: 0,
            coveredDurationMs: 0,
            durationMs: 4_000,
        });
        expect(Number.isFinite(result.overall)).toBe(true);
    });

    it('rewards stable sung pitch across most of the song', () => {
        const result = scoreVocalPerformance(
            Array.from({ length: 40 }, (_, index) => ({
                atMs: index * 100,
                frequencyHz: 261.625565,
                confidence: 1,
            })),
            4_000,
        );

        expect(result.mode).toBe('performance');
        expect(result.pitchAccuracy).toBeGreaterThan(95);
        expect(result.timingAccuracy).toBeGreaterThan(90);
        expect(result.overall).toBeGreaterThan(90);
    });

    it('penalizes unstable pitch and low-confidence samples', () => {
        const result = scoreVocalPerformance(
            Array.from({ length: 20 }, (_, index) => ({
                atMs: index * 100,
                frequencyHz: index % 2 === 0 ? 270 : 245,
                confidence: index % 3 === 0 ? 0.2 : 1,
            })),
            2_000,
        );

        expect(result.pitchAccuracy).toBeLessThan(70);
        expect(result.overall).toBeLessThan(80);
    });

    it('lowers the result when the singer only covers a short part of the song', () => {
        const full = scoreVocalPerformance(
            Array.from({ length: 40 }, (_, index) => ({
                atMs: index * 100,
                frequencyHz: 261.625565,
                confidence: 1,
            })),
            4_000,
        );
        const short = scoreVocalPerformance(
            [
                { atMs: 0, frequencyHz: 261.625565, confidence: 1 },
                { atMs: 100, frequencyHz: 261.625565, confidence: 1 },
            ],
            4_000,
        );

        expect(short.coveredDurationMs).toBeLessThan(full.coveredDurationMs);
        expect(short.overall).toBeLessThan(full.overall);
    });

    it('does not treat a silent gap between two samples as sung coverage', () => {
        const result = scoreVocalPerformance(
            [
                { atMs: 0, frequencyHz: 261.625565, confidence: 1 },
                { atMs: 3_900, frequencyHz: 261.625565, confidence: 1 },
            ],
            4_000,
        );

        expect(result.coveredDurationMs).toBeLessThan(1_000);
        expect(result.overall).toBeLessThan(80);
    });

    it('ignores valid-looking samples outside the video duration', () => {
        const result = scoreVocalPerformance(
            [{ atMs: 5_000, frequencyHz: 261.625565, confidence: 1 }],
            4_000,
        );

        expect(result.pitchAccuracy).toBe(0);
        expect(result.coveredDurationMs).toBe(0);
        expect(result.overall).toBe(0);
    });
});
