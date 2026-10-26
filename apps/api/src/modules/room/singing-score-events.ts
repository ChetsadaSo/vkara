import type { ClientMessage } from '@vkara/validators/ws/client-message';
import type { SingingScoreUpdate } from '@vkara/room';

type PublishSingingScoreMessage = Extract<ClientMessage, { type: 'publishSingingScore' }>;

const SINGING_SCORE_MAX_NOTES = 2_000;
const SINGING_SCORE_MAX_DURATION_MS = 15 * 60 * 1_000;

export type SingingScoreUpdateContext = {
    isTvConnection: boolean;
    activeVideoId: string | null;
    activeDurationMs: number | null;
    activePlaybackRevision: number;
    tvScoreCapability: string | null;
};

function isFiniteNumber(value: number): boolean {
    return Number.isFinite(value);
}

function isValidSummary(
    summary: SingingScoreUpdate['result'],
    activeDurationMs: number | null,
): boolean {
    if (!summary) return false;
    if (
        summary.overall < 0 ||
        summary.overall > 100 ||
        summary.pitchAccuracy < 0 ||
        summary.pitchAccuracy > 100 ||
        summary.timingAccuracy < 0 ||
        summary.timingAccuracy > 100 ||
        !isFiniteNumber(summary.overall) ||
        !isFiniteNumber(summary.pitchAccuracy) ||
        !isFiniteNumber(summary.timingAccuracy) ||
        !isFiniteNumber(summary.durationMs) ||
        !isFiniteNumber(summary.coveredDurationMs)
    ) {
        return false;
    }
    if (
        !Number.isSafeInteger(summary.durationMs) ||
        summary.durationMs <= 0 ||
        summary.durationMs > SINGING_SCORE_MAX_DURATION_MS ||
        !Number.isSafeInteger(summary.coveredDurationMs) ||
        summary.coveredDurationMs < 0 ||
        summary.coveredDurationMs > summary.durationMs ||
        !Number.isSafeInteger(summary.matchedNotes) ||
        summary.matchedNotes < 0 ||
        summary.matchedNotes > SINGING_SCORE_MAX_NOTES ||
        !Number.isSafeInteger(summary.totalNotes) ||
        summary.totalNotes < 0 ||
        summary.totalNotes > SINGING_SCORE_MAX_NOTES
    ) {
        return false;
    }
    if (
        activeDurationMs != null &&
        Number.isFinite(activeDurationMs) &&
        activeDurationMs > 0 &&
        summary.durationMs > Math.min(SINGING_SCORE_MAX_DURATION_MS, activeDurationMs)
    ) {
        return false;
    }
    if (summary.mode === 'performance') {
        return summary.matchedNotes === 0 && summary.totalNotes === 0;
    }
    return summary.matchedNotes <= summary.totalNotes;
}

export function validateSingingScoreUpdate(
    message: PublishSingingScoreMessage,
    context: SingingScoreUpdateContext,
): boolean {
    if (
        !context.isTvConnection ||
        !context.tvScoreCapability ||
        message.tvScoreCapability !== context.tvScoreCapability ||
        message.playbackRevision !== context.activePlaybackRevision ||
        message.videoId.length === 0
    ) {
        return false;
    }
    if (message.status !== 'idle' && message.videoId !== context.activeVideoId) return false;

    if (message.status === 'completed') {
        return Boolean(
            message.result &&
                !message.error &&
                isValidSummary(message.result, context.activeDurationMs),
        );
    }
    if (message.status === 'error') {
        return Boolean(message.error && !message.result);
    }
    return !message.result && !message.error;
}

export function toSingingScoreUpdate(
    message: PublishSingingScoreMessage,
): Extract<SingingScoreUpdate, { status: 'recording' | 'completed' | 'idle' | 'error' }> {
    return {
        videoId: message.videoId,
        playbackRevision: message.playbackRevision,
        status: message.status,
        ...(message.result ? { result: message.result } : {}),
        ...(message.error ? { error: message.error } : {}),
    };
}
