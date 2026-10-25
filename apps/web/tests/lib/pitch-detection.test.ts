import { describe, expect, it } from 'vitest';

import { estimatePitch } from '@/lib/pitch-detection';

function sineWave(frequencyHz: number, sampleRate: number, length: number): Float32Array {
    return Float32Array.from({ length }, (_, index) =>
        Math.sin((2 * Math.PI * frequencyHz * index) / sampleRate),
    );
}

describe('estimatePitch', () => {
    it('estimates the fundamental frequency of a clear voice-like tone', () => {
        const result = estimatePitch(sineWave(440, 44_100, 2_048), 44_100);

        expect(result).not.toBeNull();
        expect(result!.frequencyHz).toBeCloseTo(440, -1);
        expect(result!.confidence).toBeGreaterThan(0.8);
    });

    it('returns null for silence', () => {
        expect(estimatePitch(new Float32Array(2_048), 44_100)).toBeNull();
    });

    it('returns null for a low-confidence noisy buffer', () => {
        const noise = Float32Array.from({ length: 2_048 }, (_, index) =>
            (((index * 17) % 101) / 100 - 0.5) * 0.01,
        );

        expect(estimatePitch(noise, 44_100)).toBeNull();
    });
});
