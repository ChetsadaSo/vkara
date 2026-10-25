import type { SingingScoreStatus } from '@/hooks/use-singing-score';

const MIN_LATENCY_MS = 0;
const MAX_LATENCY_MS = 500;

export function canStartSingingScore(input: {
    enabled: boolean;
    hasReference: boolean;
    isPlaying: boolean;
    status: SingingScoreStatus;
}): boolean {
    return (
        input.enabled &&
        input.hasReference &&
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
