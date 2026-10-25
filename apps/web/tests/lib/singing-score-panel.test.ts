import { describe, expect, it } from 'vitest';

import {
    canStartSingingScore,
    clampSingingScoreLatency,
    formatSingingScorePercent,
} from '@/lib/singing-score-panel';

describe('singing score panel helpers', () => {
    it('does not allow starting without a supported reference or playing room', () => {
        expect(
            canStartSingingScore({
                enabled: true,
                hasReference: false,
                isPlaying: true,
                status: 'idle',
            }),
        ).toBe(false);
        expect(
            canStartSingingScore({
                enabled: true,
                hasReference: true,
                isPlaying: false,
                status: 'idle',
            }),
        ).toBe(false);
        expect(
            canStartSingingScore({
                enabled: true,
                hasReference: true,
                isPlaying: true,
                status: 'recording',
            }),
        ).toBe(false);
    });

    it('clamps latency calibration to the safe local range', () => {
        expect(clampSingingScoreLatency(-10)).toBe(0);
        expect(clampSingingScoreLatency('120.6')).toBe(121);
        expect(clampSingingScoreLatency(9999)).toBe(500);
    });

    it('formats score labels without exposing invalid values', () => {
        expect(formatSingingScorePercent(91.4)).toBe('91%');
        expect(formatSingingScorePercent(null)).toBe('—');
        expect(formatSingingScorePercent(Number.NaN)).toBe('—');
    });
});
