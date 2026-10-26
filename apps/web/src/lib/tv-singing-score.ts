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

const SINGING_SCORE_MAX_NOTES = 2_000;
const SINGING_SCORE_MAX_DURATION_MS = 15 * 60 * 1_000;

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

function isBoundedPercent(value: number): boolean {
    return Number.isFinite(value) && value >= 0 && value <= 100;
}

function isSafeCount(value: number, max: number): boolean {
    return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

export function toSingingScoreSummary(result: SingingScore): SingingScoreSummary | null {
    if (
        !isBoundedPercent(result.overall) ||
        !isBoundedPercent(result.pitchAccuracy) ||
        !isBoundedPercent(result.timingAccuracy) ||
        !isSafeCount(result.matchedNotes, SINGING_SCORE_MAX_NOTES) ||
        !isSafeCount(result.totalNotes, SINGING_SCORE_MAX_NOTES) ||
        !Number.isSafeInteger(result.durationMs) ||
        result.durationMs <= 0 ||
        result.durationMs > SINGING_SCORE_MAX_DURATION_MS ||
        !isSafeCount(result.coveredDurationMs, SINGING_SCORE_MAX_DURATION_MS) ||
        result.coveredDurationMs > result.durationMs ||
        result.matchedNotes > result.totalNotes ||
        (result.mode === 'performance' && (result.matchedNotes !== 0 || result.totalNotes !== 0))
    ) {
        return null;
    }

    return {
        mode: result.mode,
        overall: result.overall,
        pitchAccuracy: result.pitchAccuracy,
        timingAccuracy: result.timingAccuracy,
        matchedNotes: result.matchedNotes,
        totalNotes: result.totalNotes,
        durationMs: result.durationMs,
        coveredDurationMs: result.coveredDurationMs,
    };
}

export function shouldDiscardTvSingingScoreSession(
    previousVideoId: string | null,
    nextVideoId: string | null,
    previousPlaybackRevision: number | null = null,
    nextPlaybackRevision: number | null = null,
): boolean {
    return Boolean(
        previousVideoId &&
            (previousVideoId !== nextVideoId ||
                (previousPlaybackRevision !== null &&
                    nextPlaybackRevision !== null &&
                    previousPlaybackRevision !== nextPlaybackRevision)),
    );
}

export function shouldAcceptSingingScoreUpdate(
    update: SingingScoreUpdate,
    activeVideoId: string | null,
    activePlaybackRevision: number | null = null,
): boolean {
    if (!update.videoId) return false;
    if (activePlaybackRevision !== null && update.playbackRevision !== activePlaybackRevision) {
        return false;
    }
    if (update.status === 'idle' && activeVideoId === null) return true;
    return Boolean(activeVideoId && update.videoId === activeVideoId);
}
