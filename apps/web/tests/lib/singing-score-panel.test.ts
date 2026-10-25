import { describe, expect, it, vi } from 'vitest';

import { stopSingingScoreStream } from '@/hooks/use-singing-score';
import {
    canStartSingingScore,
    clampSingingScoreLatency,
    formatSingingScorePercent,
    formatSingingScoreCoverage,
    formatSingingScoreModeLabel,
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

    it('allows the basic performance fallback when a song has no reference melody', () => {
        expect(
            canStartSingingScore({
                enabled: true,
                hasReference: false,
                allowPerformance: true,
                isPlaying: true,
                status: 'idle',
            }),
        ).toBe(true);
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
        expect(
            formatSingingScoreModeLabel('performance', {
                reference: 'Reference melody',
                performance: 'Basic performance score',
            }),
        ).toBe('Basic performance score');
        expect(formatSingingScoreCoverage(1_000, 4_000)).toBe('25%');
        expect(formatSingingScoreCoverage(0, 0)).toBe('—');
    });

    it('stops every microphone track during capture cleanup', () => {
        const firstStop = vi.fn();
        const secondStop = vi.fn();
        stopSingingScoreStream({
            getTracks: () => [{ stop: firstStop }, { stop: secondStop }],
        });

        expect(firstStop).toHaveBeenCalledOnce();
        expect(secondStop).toHaveBeenCalledOnce();
    });
});
