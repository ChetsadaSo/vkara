import type { SingingScore } from '@vkara/singing-score';
import type { SingingScoreSummary, SingingScoreUpdate } from '@vkara/room';

import type { SingingScoreStatus } from '@/hooks/use-singing-score';

export type TvSingingScoreStartInput = {
    featureEnabled: boolean;
    isTvClient: boolean;
    playingVideoId: string | null;
    durationMs: number;
    status: SingingScoreStatus;
};

export function canStartTvSingingScore(input: TvSingingScoreStartInput): boolean {
    return (
        input.featureEnabled &&
        input.isTvClient &&
        Boolean(input.playingVideoId) &&
        Number.isFinite(input.durationMs) &&
        input.durationMs > 0 &&
        input.status !== 'starting' &&
        input.status !== 'recording'
    );
}

function boundedPercent(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.round(Math.min(100, Math.max(0, value)));
}

function boundedCount(value: number, max = Number.POSITIVE_INFINITY): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(max, Math.max(0, Math.floor(value)));
}

export function toSingingScoreSummary(result: SingingScore): SingingScoreSummary {
    const durationMs = Math.max(
        1,
        boundedCount(Number.isFinite(result.durationMs) ? result.durationMs : 1),
    );
    const totalNotes = boundedCount(result.totalNotes);
    const matchedNotes = boundedCount(result.matchedNotes, totalNotes);

    return {
        mode: result.mode,
        overall: boundedPercent(result.overall),
        pitchAccuracy: boundedPercent(result.pitchAccuracy),
        timingAccuracy: boundedPercent(result.timingAccuracy),
        matchedNotes,
        totalNotes,
        durationMs,
        coveredDurationMs: boundedCount(result.coveredDurationMs, durationMs),
    };
}

export function shouldAcceptSingingScoreUpdate(
    update: SingingScoreUpdate,
    activeVideoId: string | null,
): boolean {
    if (!update.videoId) return false;
    if (update.status === 'idle' && activeVideoId === null) return true;
    return Boolean(activeVideoId && update.videoId === activeVideoId);
}
