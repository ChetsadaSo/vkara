import type { ClientMessage } from '@vkara/validators/ws/client-message';
import type { SingingScoreUpdate } from '@vkara/room';

type PublishSingingScoreMessage = Extract<ClientMessage, { type: 'publishSingingScore' }>;

export type SingingScoreUpdateContext = {
    isTvConnection: boolean;
    activeVideoId: string | null;
};

function isFiniteNumber(value: number): boolean {
    return Number.isFinite(value);
}

function isValidSummary(summary: SingingScoreUpdate['result']): boolean {
    if (!summary) return false;
    if (
        summary.overall < 0 ||
        summary.overall > 100 ||
        summary.pitchAccuracy < 0 ||
        summary.pitchAccuracy > 100 ||
        summary.timingAccuracy < 0 ||
        summary.timingAccuracy > 100 ||
        summary.durationMs <= 0 ||
        summary.coveredDurationMs < 0 ||
        summary.coveredDurationMs > summary.durationMs ||
        summary.matchedNotes < 0 ||
        summary.totalNotes < 0 ||
        !Number.isInteger(summary.matchedNotes) ||
        !Number.isInteger(summary.totalNotes) ||
        !isFiniteNumber(summary.overall) ||
        !isFiniteNumber(summary.pitchAccuracy) ||
        !isFiniteNumber(summary.timingAccuracy) ||
        !isFiniteNumber(summary.durationMs) ||
        !isFiniteNumber(summary.coveredDurationMs)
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
    if (!context.isTvConnection || message.videoId.length === 0) return false;
    if (message.status !== 'idle' && message.videoId !== context.activeVideoId) return false;

    if (message.status === 'completed') {
        return Boolean(message.result && !message.error && isValidSummary(message.result));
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
        status: message.status,
        ...(message.result ? { result: message.result } : {}),
        ...(message.error ? { error: message.error } : {}),
    };
}
