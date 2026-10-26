'use client';

import { Gauge, Mic2, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { parseEnvFlagValue } from '@vkara/env';
import type { ReferenceMelody, SingingScore, SingingScoreMode } from '@vkara/singing-score';

import { useSingingScore } from '@/hooks/use-singing-score';
import { useWebSocket } from '@/providers/websocket-provider';
import { useScopedI18n } from '@/locales/client';
import { env } from '@/env';
import { fetchSingingReference } from '@/services/singing-score-api';
import { useYouTubeStore } from '@/store/youtubeStore';
import {
    canStartTvSingingScore,
    shouldDiscardTvSingingScoreSession,
    toSingingScoreSummary,
} from '@/lib/tv-singing-score';
import {
    clampSingingScoreLatency,
    formatSingingScoreCoverage,
    formatSingingScoreModeLabel,
    formatSingingScorePercent,
} from '@/lib/singing-score-panel';
import {
    tvSettingsIconPlate,
    tvSettingsLabel,
    tvSettingsRow,
    tvSettingsSectionLabel,
} from '@/lib/tv-focus-styles';
import { cn } from '@/lib/utils';

import { TvFocusable } from './tv-focusable';

type TvSingingScorePanelProps = {
    scrollContainerRef: RefObject<HTMLDivElement | null>;
    handleUpPeekScroll: (direction: string) => boolean;
};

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

function isPublishableMicrophoneError(
    error: string | null,
): error is 'microphone_denied' | 'microphone_unsupported' {
    return error === 'microphone_denied' || error === 'microphone_unsupported';
}

export function TvSingingScorePanel({
    scrollContainerRef,
    handleUpPeekScroll,
}: TvSingingScorePanelProps) {
    const t = useScopedI18n('singingScore');
    const featureEnabled = parseEnvFlagValue(env.NEXT_PUBLIC_VKARA_SINGING_SCORE, false);
    const room = useYouTubeStore((state) => state.room);
    const tvScoreCapability = useYouTubeStore((state) => state.tvScoreCapability);
    const playingVideo = room?.playingNow ?? null;
    const playingId = playingVideo?.id ?? null;
    const playbackRevision = room?.playbackRevision ?? null;
    const playingDurationMs = Math.max(0, (playingVideo?.duration ?? 0) * 1_000);
    const currentTimeMs = Math.max(0, (room?.currentTime ?? 0) * 1_000);
    const isPlaying = Boolean(room?.isPlaying && playingId);
    const [reference, setReference] = useState<ReferenceMelody | null>(null);
    const [referenceStatus, setReferenceStatus] = useState<ReferenceStatus>('idle');
    const [latencyMs, setLatencyMs] = useState(0);
    const timelineStartRef = useRef(currentTimeMs);
    const previousPlayingIdRef = useRef(playingId);
    const previousPlaybackRevisionRef = useRef(playbackRevision);
    const publishedRecordingSessionKeyRef = useRef<string | null>(null);
    const suppressStaleRecordingRef = useRef(false);
    const scoreSessionKey =
        playingId && playbackRevision !== null ? `${playingId}:${playbackRevision}` : null;
    const hasReference = referenceStatus === 'supported' && Boolean(reference);
    const performanceFallbackAvailable = Boolean(
        playingId &&
        playingDurationMs > 0 &&
        (referenceStatus === 'unsupported' || referenceStatus === 'error'),
    );
    const scoringMode: SingingScoreMode = hasReference ? 'reference' : 'performance';
    const {
        connectionStatus,
        ensureConnectedAndSend: sendWithContext,
    } = useWebSocket();

    const publishUpdate = useCallback(
        (
            status: 'recording' | 'completed' | 'idle' | 'error',
            result?: SingingScore,
            error?: 'microphone_denied' | 'microphone_unsupported',
        ) => {
            if (!playingId || playbackRevision === null || !tvScoreCapability) return;
            const summary = result ? toSingingScoreSummary(result) : null;
            if (result && !summary) return;
            sendWithContext({
                type: 'publishSingingScore',
                videoId: playingId,
                playbackRevision,
                tvScoreCapability,
                status,
                ...(summary ? { result: summary } : {}),
                ...(error ? { error } : {}),
            });
        },
        [playbackRevision, playingId, sendWithContext, tvScoreCapability],
    );

    const handleResult = useCallback(
        (result: SingingScore) => publishUpdate('completed', result),
        [publishUpdate],
    );
    const handleScoreError = useCallback(
        (message: string) => {
            if (isPublishableMicrophoneError(message)) publishUpdate('error', undefined, message);
        },
        [publishUpdate],
    );

    const score = useSingingScore({
        reference,
        mode: scoringMode,
        startTimeMs: timelineStartRef.current,
        durationMs: playingDurationMs,
        latencyMs,
        enabled: featureEnabled && isPlaying && (hasReference || performanceFallbackAvailable),
        onResult: handleResult,
        onError: handleScoreError,
    });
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
        if (
            shouldDiscardTvSingingScoreSession(
                previousPlayingIdRef.current,
                playingId,
                previousPlaybackRevisionRef.current,
                playbackRevision,
            )
        ) {
            // The scoring hook updates its refs before this effect runs. Stopping
            // here could therefore score the old microphone samples with the new
            // video's metadata. A track change discards the session instead.
            suppressStaleRecordingRef.current = true;
            resetSinging();
            publishedRecordingSessionKeyRef.current = null;
            timelineStartRef.current = currentTimeMs;
        }
        previousPlayingIdRef.current = playingId;
        previousPlaybackRevisionRef.current = playbackRevision;
    }, [currentTimeMs, playbackRevision, playingId, resetSinging]);

    useEffect(() => {
        if (!isPlaying && (score.status === 'starting' || score.status === 'recording')) {
            publishUpdate('idle');
            resetSinging();
            publishedRecordingSessionKeyRef.current = null;
        }
    }, [isPlaying, publishUpdate, resetSinging, score.status]);

    useEffect(() => {
        if (suppressStaleRecordingRef.current) {
            if (score.status !== 'starting' && score.status !== 'recording') {
                suppressStaleRecordingRef.current = false;
            }
            return;
        }
        if (score.status === 'recording' && isPlaying && scoreSessionKey) {
            if (publishedRecordingSessionKeyRef.current !== scoreSessionKey) {
                publishedRecordingSessionKeyRef.current = scoreSessionKey;
                publishUpdate('recording');
            }
            return;
        }
        if (score.status !== 'starting' && score.status !== 'recording') {
            publishedRecordingSessionKeyRef.current = null;
            timelineStartRef.current = currentTimeMs;
        }
    }, [currentTimeMs, isPlaying, publishUpdate, score.status, scoreSessionKey]);

    useEffect(() => {
        return () => {
            publishUpdate('idle');
            resetSinging();
        };
    }, [publishUpdate, resetSinging]);

    if (!featureEnabled) return null;

    const canStart = canStartTvSingingScore({
        featureEnabled,
        isTvClient: true,
        playingVideoId: playingId,
        durationMs: playingDurationMs,
        status: score.status,
    }) && connectionStatus === 'OPEN' && Boolean(tvScoreCapability && playbackRevision !== null);
    const hookError = errorLabel(score.error, t);
    const showScoringControls = hasReference || performanceFallbackAvailable;
    const cycleLatency = () => {
        setLatencyMs((current) => clampSingingScoreLatency(current >= 500 ? 0 : current + 100));
    };

    return (
        <section className="space-y-3 border-t border-white/15 pt-6">
            <p className={tvSettingsSectionLabel()}>{t('title')}</p>
            <div className="flex items-start gap-3 rounded-2xl border border-white/15 bg-white/10 px-5 py-4">
                <span className={cn(tvSettingsIconPlate(false), 'shrink-0')}>
                    <Gauge className="h-6 w-6" strokeWidth={2.5} aria-hidden />
                </span>
                <div className="min-w-0">
                    <p className={tvSettingsLabel(false)}>{t('description')}</p>
                    <p className="mt-1 text-sm leading-6 text-zinc-300">
                        {t('microphonePermission')}
                    </p>
                </div>
            </div>

            {!playingId ? <p className="text-sm text-zinc-300">{t('noRoom')}</p> : null}
            {playingId && referenceStatus === 'loading' ? (
                <p className="text-sm text-zinc-300">{t('loadingReference')}</p>
            ) : null}
            {playingId && referenceStatus === 'error' ? (
                <p className="text-sm text-red-200">{t('referenceFailed')}</p>
            ) : null}
            {playingId && referenceStatus === 'unsupported' ? (
                <p className="text-sm leading-6 text-zinc-300">{t('performanceDescription')}</p>
            ) : null}

            {showScoringControls ? (
                <div className="space-y-3">
                    <p className="text-sm leading-6 text-zinc-300">
                        {hasReference ? t('supportedHint') : t('performanceHint')}
                    </p>

                    {hasReference ? (
                        <TvFocusable
                            focusKey="TV_SETTINGS_SINGING_SCORE_LATENCY"
                            accessibilityLabel={`${t('latency')}: ${latencyMs} ms`}
                            suppressFocusChrome
                            scrollIntoViewOnFocus
                            scrollContainerRef={scrollContainerRef}
                            onEnterPress={cycleLatency}
                            onArrowPress={(direction) => {
                                if (direction === 'up') return handleUpPeekScroll(direction);
                                if (direction === 'left' || direction === 'right') {
                                    cycleLatency();
                                    return false;
                                }
                                return true;
                            }}
                            className={({ focused }) => tvSettingsRow(focused)}
                        >
                            {({ focused }) => (
                                <>
                                    <span className={tvSettingsIconPlate(focused)} aria-hidden>
                                        <span className="text-lg font-bold">{latencyMs}</span>
                                    </span>
                                    <span className={tvSettingsLabel(focused)}>
                                        {t('latency')} · {t('latencyHint')}
                                    </span>
                                </>
                            )}
                        </TvFocusable>
                    ) : null}

                    <p className="text-sm text-zinc-300">
                        {score.status === 'recording' ? t('recording') : t('microphonePermission')}
                    </p>
                    <TvFocusable
                        focusKey="TV_SETTINGS_SINGING_SCORE_ACTION"
                        accessibilityLabel={score.status === 'recording' ? t('stop') : t('start')}
                        disabled={!canStart && score.status !== 'recording'}
                        suppressFocusChrome
                        scrollIntoViewOnFocus
                        scrollContainerRef={scrollContainerRef}
                        onEnterPress={score.status === 'recording' ? score.stop : () => void score.start()}
                        onArrowPress={(direction) => {
                            if (direction === 'up') return handleUpPeekScroll(direction);
                            return true;
                        }}
                        className={({ focused }) => tvSettingsRow(focused)}
                    >
                        {({ focused }) => (
                            <>
                                <span className={tvSettingsIconPlate(focused)}>
                                    {score.status === 'recording' ? (
                                        <Square className="h-6 w-6" strokeWidth={2.5} aria-hidden />
                                    ) : (
                                        <Mic2 className="h-6 w-6" strokeWidth={2.5} aria-hidden />
                                    )}
                                </span>
                                <span className={tvSettingsLabel(focused)}>
                                    {score.status === 'recording' ? t('stop') : t('start')}
                                </span>
                            </>
                        )}
                    </TvFocusable>

                    {score.result ? (
                        <div className="space-y-3 rounded-2xl border border-white/20 bg-black/30 p-5" aria-live="polite">
                            <p className="text-lg font-semibold text-white">
                                {t('scoreTitle')} ·{' '}
                                {formatSingingScoreModeLabel(score.result.mode, {
                                    reference: t('referenceMode'),
                                    performance: t('performanceMode'),
                                })}
                            </p>
                            <div className="grid grid-cols-3 gap-2 text-center">
                                <div>
                                    <p className="text-4xl font-bold tabular-nums text-white">
                                        {formatSingingScorePercent(score.result.overall)}
                                    </p>
                                    <p className="text-sm text-zinc-300">{t('overall')}</p>
                                </div>
                                <div>
                                    <p className="text-3xl font-semibold tabular-nums text-white">
                                        {formatSingingScorePercent(score.result.pitchAccuracy)}
                                    </p>
                                    <p className="text-sm text-zinc-300">
                                        {score.result.mode === 'performance'
                                            ? t('vocalStability')
                                            : t('pitchAccuracy')}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-3xl font-semibold tabular-nums text-white">
                                        {formatSingingScorePercent(score.result.timingAccuracy)}
                                    </p>
                                    <p className="text-sm text-zinc-300">
                                        {score.result.mode === 'performance'
                                            ? t('coverageAccuracy')
                                            : t('timingAccuracy')}
                                    </p>
                                </div>
                            </div>
                            <p className="text-center text-sm text-zinc-300">
                                {t('coverage', {
                                    percent: formatSingingScoreCoverage(
                                        score.result.coveredDurationMs,
                                        score.result.durationMs,
                                    ),
                                })}
                            </p>
                            {score.result.mode === 'performance' ? (
                                <p className="text-center text-xs text-zinc-400">
                                    {t('performanceResultHint')}
                                </p>
                            ) : (
                                <p className="text-center text-xs text-zinc-400">
                                    {t('matchedNotes', {
                                        matched: score.result.matchedNotes,
                                        total: score.result.totalNotes,
                                    })}
                                </p>
                            )}
                        </div>
                    ) : null}
                    {hookError ? <p className="text-sm text-red-200">{hookError}</p> : null}
                </div>
            ) : null}
        </section>
    );
}
