import type { SingingScoreStatus } from '@/hooks/use-singing-score';
import type { SingingScoreMode } from '@vkara/singing-score';

const MIN_LATENCY_MS = 0;
const MAX_LATENCY_MS = 500;

export function canStartSingingScore(input: {
    enabled: boolean;
    hasReference: boolean;
    allowPerformance?: boolean;
    isPlaying: boolean;
    status: SingingScoreStatus;
}): boolean {
    return (
        input.enabled &&
        (input.hasReference || input.allowPerformance === true) &&
        input.isPlaying &&
        input.status !== 'starting' &&
        input.status !== 'recording'
    );
}

export function clampSingingScoreLatency(value: number | string): number {
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed)) return MIN_LATENCY_MS;
    return Math.round(Math.min(MAX_LATENCY_MS, Math.max(MIN_LATENCY_MS, parsed)));
}

export function formatSingingScorePercent(value: number | null | undefined): string {
    return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}%` : '—';
}

export function formatSingingScoreCoverage(
    coveredDurationMs: number | null | undefined,
    durationMs: number | null | undefined,
): string {
    if (
        typeof coveredDurationMs !== 'number' ||
        typeof durationMs !== 'number' ||
        !Number.isFinite(coveredDurationMs) ||
        !Number.isFinite(durationMs) ||
        durationMs <= 0
    ) {
        return '—';
    }
    return formatSingingScorePercent((Math.max(0, coveredDurationMs) / durationMs) * 100);
}

export function formatSingingScoreModeLabel(
    mode: SingingScoreMode,
    labels: { reference: string; performance: string },
): string {
    return mode === 'reference' ? labels.reference : labels.performance;
}
