'use client';

import { Gauge, Mic2, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ReferenceMelody, SingingScoreMode } from '@vkara/singing-score';
import { parseEnvFlagValue } from '@vkara/env';

import { Button } from '@/components/ui/button';
import { useSingingScore } from '@/hooks/use-singing-score';
import { env } from '@/env';
import { useScopedI18n } from '@/locales/client';
import { fetchSingingReference } from '@/services/singing-score-api';
import { useYouTubeStore } from '@/store/youtubeStore';
import {
    canStartSingingScore,
    clampSingingScoreLatency,
    formatSingingScoreCoverage,
    formatSingingScoreModeLabel,
    formatSingingScorePercent,
} from '@/lib/singing-score-panel';

type ReferenceStatus = 'idle' | 'loading' | 'supported' | 'unsupported' | 'error';

function errorLabel(
    error: string | null,
    t: ReturnType<typeof useScopedI18n<'singingScore'>>,
): string | null {
    if (!error) return null;
    if (error === 'microphone_denied') return t('microphoneDenied');
    if (error === 'microphone_unsupported') return t('microphoneUnsupported');
    return error;
}

export function SingingScorePanel() {
    const t = useScopedI18n('singingScore');
    const featureEnabled = parseEnvFlagValue(env.NEXT_PUBLIC_VKARA_SINGING_SCORE, false);
    const room = useYouTubeStore((state) => state.room);
    const playingVideo = room?.playingNow ?? null;
    const playingId = playingVideo?.id ?? null;
    const playingDurationMs = Math.max(0, (playingVideo?.duration ?? 0) * 1_000);
    const currentTimeMs = Math.max(0, (room?.currentTime ?? 0) * 1_000);
    const isPlaying = Boolean(room?.isPlaying && playingId);
    const [reference, setReference] = useState<ReferenceMelody | null>(null);
    const [referenceStatus, setReferenceStatus] = useState<ReferenceStatus>('idle');
    const [latencyMs, setLatencyMs] = useState(0);
    const timelineStartRef = useRef(currentTimeMs);
    const previousPlayingIdRef = useRef(playingId);
    const hasReference = referenceStatus === 'supported' && Boolean(reference);
    const performanceFallbackAvailable = Boolean(
        playingId &&
        playingDurationMs > 0 &&
        (referenceStatus === 'unsupported' || referenceStatus === 'error'),
    );
    const scoringMode: SingingScoreMode = hasReference ? 'reference' : 'performance';

    const score = useSingingScore({
        reference,
        mode: scoringMode,
        startTimeMs: timelineStartRef.current,
        durationMs: playingDurationMs,
        latencyMs,
        enabled: featureEnabled && isPlaying && (hasReference || performanceFallbackAvailable),
    });
    const stopSinging = score.stop;
    const resetSinging = score.reset;

    useEffect(() => {
        if (!featureEnabled || !playingId) {
            setReference(null);
            setReferenceStatus(playingId ? 'unsupported' : 'idle');
            return;
        }

        let cancelled = false;
        setReference(null);
        setReferenceStatus('loading');
        void fetchSingingReference(playingId)
            .then((response) => {
                if (cancelled) return;
                if (response.supported && response.reference) {
                    setReference(response.reference);
                    setReferenceStatus('supported');
                } else {
                    setReferenceStatus('unsupported');
                }
            })
            .catch(() => {
                if (!cancelled) setReferenceStatus('error');
            });

        return () => {
            cancelled = true;
        };
    }, [featureEnabled, playingId]);

    useEffect(() => {
        if (previousPlayingIdRef.current && previousPlayingIdRef.current !== playingId) {
            stopSinging();
            resetSinging();
        }
        previousPlayingIdRef.current = playingId;
    }, [playingId, resetSinging, stopSinging]);

    useEffect(() => {
        if (!isPlaying && (score.status === 'starting' || score.status === 'recording')) {
            stopSinging();
        }
    }, [isPlaying, score.status, stopSinging]);

    useEffect(() => {
        if (score.status !== 'starting' && score.status !== 'recording') {
            timelineStartRef.current = currentTimeMs;
        }
    }, [currentTimeMs, playingId, score.status]);

    if (!featureEnabled) return null;

    const canStart = canStartSingingScore({
        enabled: featureEnabled,
        hasReference,
        allowPerformance: performanceFallbackAvailable,
        isPlaying,
        status: score.status,
    });
    const hookError = errorLabel(score.error, t);
    const showScoringControls = hasReference || performanceFallbackAvailable;

    return (
        <div className="border-t px-4 py-3.5">
            <div className="space-y-3">
                <div className="flex items-start gap-3">
                    <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-medium">{t('title')}</p>
                        <p className="text-xs text-muted-foreground">{t('description')}</p>
                    </div>
                </div>

                {!playingId ? <p className="text-xs text-muted-foreground">{t('noRoom')}</p> : null}
                {playingId && referenceStatus === 'loading' ? (
                    <p className="text-xs text-muted-foreground">{t('loadingReference')}</p>
                ) : null}
                {playingId && referenceStatus === 'error' ? (
                    <p className="text-xs text-destructive">{t('referenceFailed')}</p>
                ) : null}
                {playingId && referenceStatus === 'unsupported' ? (
                    <div className="space-y-1 rounded-md border border-dashed p-3">
                        <p className="text-xs font-medium">{t('performanceTitle')}</p>
                        <p className="text-xs text-muted-foreground">
                            {t('performanceDescription')}
                        </p>
                    </div>
                ) : null}
                {playingId && referenceStatus === 'error' && performanceFallbackAvailable ? (
                    <div className="space-y-1 rounded-md border border-dashed p-3">
                        <p className="text-xs font-medium">{t('performanceTitle')}</p>
                        <p className="text-xs text-muted-foreground">
                            {t('performanceDescription')}
                        </p>
                    </div>
                ) : null}

                {showScoringControls ? (
                    <div className="space-y-3">
                        <p className="text-xs text-muted-foreground">
                            {hasReference ? t('supportedHint') : t('performanceHint')}
                        </p>
                        {hasReference ? (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                    <label htmlFor="singing-score-latency">{t('latency')}</label>
                                    <span className="tabular-nums text-muted-foreground">
                                        {latencyMs} ms
                                    </span>
                                </div>
                                <input
                                    id="singing-score-latency"
                                    type="range"
                                    min={0}
                                    max={500}
                                    step={1}
                                    value={latencyMs}
                                    onChange={(event) =>
                                        setLatencyMs(clampSingingScoreLatency(event.target.value))
                                    }
                                    className="w-full accent-primary"
                                    aria-describedby="singing-score-latency-hint"
                                />
                                <p
                                    id="singing-score-latency-hint"
                                    className="text-[11px] text-muted-foreground"
                                >
                                    {t('latencyHint')}
                                </p>
                            </div>
                        ) : null}

                        <p className="text-xs text-muted-foreground">
                            {score.status === 'recording'
                                ? t('recording')
                                : t('microphonePermission')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                            {score.status === 'recording' ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 px-2 text-xs"
                                    onClick={score.stop}
                                >
                                    <Square className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                    {t('stop')}
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 px-2 text-xs"
                                    disabled={!canStart}
                                    onClick={() => void score.start()}
                                >
                                    <Mic2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                    {t('start')}
                                </Button>
                            )}
                            {!isPlaying && score.status !== 'recording' ? (
                                <span className="text-[11px] text-muted-foreground">
                                    {t('pausedHint')}
                                </span>
                            ) : null}
                        </div>

                        {score.result ? (
                            <div
                                className="space-y-2 rounded-md border bg-background/50 p-3"
                                aria-live="polite"
                            >
                                <p className="text-xs font-medium">
                                    {t('scoreTitle')} ·{' '}
                                    {formatSingingScoreModeLabel(score.result.mode, {
                                        reference: t('referenceMode'),
                                        performance: t('performanceMode'),
                                    })}
                                </p>
                                <div className="grid grid-cols-3 gap-2 text-center">
                                    <div>
                                        <p className="text-lg font-semibold tabular-nums">
                                            {formatSingingScorePercent(score.result.overall)}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {t('overall')}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-lg font-semibold tabular-nums">
                                            {formatSingingScorePercent(score.result.pitchAccuracy)}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {score.result.mode === 'performance'
                                                ? t('vocalStability')
                                                : t('pitchAccuracy')}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-lg font-semibold tabular-nums">
                                            {formatSingingScorePercent(score.result.timingAccuracy)}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground">
                                            {score.result.mode === 'performance'
                                                ? t('coverageAccuracy')
                                                : t('timingAccuracy')}
                                        </p>
                                    </div>
                                </div>
                                <p className="text-center text-[11px] text-muted-foreground">
                                    {t('coverage', {
                                        percent: formatSingingScoreCoverage(
                                            score.result.coveredDurationMs,
                                            score.result.durationMs,
                                        ),
                                    })}
                                </p>
                                {score.result.mode === 'performance' ? (
                                    <p className="text-center text-[11px] text-muted-foreground">
                                        {t('performanceResultHint')}
                                    </p>
                                ) : null}
                                {score.result.mode === 'reference' ? (
                                    <p className="text-center text-[11px] text-muted-foreground">
                                        {t('matchedNotes', {
                                            matched: score.result.matchedNotes,
                                            total: score.result.totalNotes,
                                        })}
                                    </p>
                                ) : null}
                            </div>
                        ) : null}
                        {hookError ? <p className="text-xs text-destructive">{hookError}</p> : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
}
