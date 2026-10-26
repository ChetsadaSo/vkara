'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
    scoreSinging,
    scoreVocalPerformance,
    type PitchSample,
    type ReferenceMelody,
    type SingingScore,
    type SingingScoreMode,
} from '@vkara/singing-score';

import { estimatePitch } from '@/lib/pitch-detection';

export type SingingScoreStatus = 'idle' | 'starting' | 'recording' | 'completed' | 'error';

type UseSingingScoreOptions = {
    reference: ReferenceMelody | null;
    mode: SingingScoreMode;
    startTimeMs: number;
    durationMs: number;
    latencyMs: number;
    enabled?: boolean;
    onResult?: (result: SingingScore) => void;
    onError?: (message: string) => void;
};

type AudioContextWithState = AudioContext & {
    resume?: () => Promise<void>;
};

// At the analyser's requestAnimationFrame cadence this covers roughly 16
// minutes, matching the package's 15-minute reference safety bound.
const MAX_SAMPLES = 60_000;

type StoppableMediaStream = {
    getTracks: () => Array<{ stop: () => void }>;
};

export function stopSingingScoreStream(stream: StoppableMediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
}

function closeSingingScoreContext(context: AudioContextWithState | null): void {
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
}

export function useSingingScore({
    reference,
    mode,
    startTimeMs,
    durationMs,
    latencyMs,
    enabled = true,
    onResult,
    onError,
}: UseSingingScoreOptions) {
    const [status, setStatus] = useState<SingingScoreStatus>('idle');
    const [result, setResult] = useState<SingingScore | null>(null);
    const [error, setError] = useState<string | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const contextRef = useRef<AudioContextWithState | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const samplesRef = useRef<PitchSample[]>([]);
    const startedAtRef = useRef(0);
    const requestIdRef = useRef(0);
    const statusRef = useRef(status);
    const referenceRef = useRef(reference);
    const modeRef = useRef(mode);
    const startTimeMsRef = useRef(startTimeMs);
    const durationMsRef = useRef(durationMs);
    const latencyMsRef = useRef(latencyMs);
    const enabledRef = useRef(enabled);
    const onResultRef = useRef(onResult);
    const onErrorRef = useRef(onError);

    useEffect(() => {
        statusRef.current = status;
    }, [status]);
    useEffect(() => {
        referenceRef.current = reference;
        modeRef.current = mode;
        startTimeMsRef.current = startTimeMs;
        durationMsRef.current = durationMs;
        latencyMsRef.current = latencyMs;
        enabledRef.current = enabled;
        onResultRef.current = onResult;
        onErrorRef.current = onError;
    }, [durationMs, enabled, latencyMs, mode, onError, onResult, reference, startTimeMs]);

    const setCurrentStatus = useCallback((next: SingingScoreStatus) => {
        statusRef.current = next;
        setStatus(next);
    }, []);

    const releaseAudio = useCallback(() => {
        if (animationFrameRef.current !== null) {
            window.cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
        }
        stopSingingScoreStream(streamRef.current);
        streamRef.current = null;
        const context = contextRef.current;
        contextRef.current = null;
        closeSingingScoreContext(context);
    }, []);

    const finish = useCallback(() => {
        const samples = samplesRef.current;
        samplesRef.current = [];
        releaseAudio();
        const currentReference = referenceRef.current;
        if (currentReference && modeRef.current === 'reference') {
            const nextResult = scoreSinging(currentReference, samples, {
                latencyMs: latencyMsRef.current,
            });
            setResult(nextResult);
            setCurrentStatus('completed');
            onResultRef.current?.(nextResult);
            return nextResult;
        }
        if (modeRef.current !== 'performance') {
            setCurrentStatus('completed');
            return null;
        }
        const nextResult = scoreVocalPerformance(samples, durationMsRef.current);
        setResult(nextResult);
        setCurrentStatus('completed');
        onResultRef.current?.(nextResult);
        return nextResult;
    }, [releaseAudio, setCurrentStatus]);

    const stop = useCallback(() => {
        if (statusRef.current !== 'starting' && statusRef.current !== 'recording') return;
        requestIdRef.current += 1;
        finish();
    }, [finish]);

    const start = useCallback(async () => {
        const canScore =
            modeRef.current === 'performance'
                ? durationMsRef.current > 0
                : Boolean(referenceRef.current);
        if (
            !enabledRef.current ||
            !canScore ||
            statusRef.current === 'starting' ||
            statusRef.current === 'recording'
        ) {
            return;
        }
        if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            const message = 'microphone_unsupported';
            setError(message);
            setCurrentStatus('error');
            onErrorRef.current?.(message);
            return;
        }
        if (typeof AudioContext === 'undefined') {
            const message = 'microphone_unsupported';
            setError(message);
            setCurrentStatus('error');
            onErrorRef.current?.(message);
            return;
        }

        const requestId = requestIdRef.current + 1;
        requestIdRef.current = requestId;
        setError(null);
        setResult(null);
        samplesRef.current = [];
        setCurrentStatus('starting');

        let localStream: MediaStream | null = null;
        let localContext: AudioContextWithState | null = null;
        try {
            localStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                },
            });
            if (requestIdRef.current !== requestId || !enabledRef.current) {
                stopSingingScoreStream(localStream);
                if (requestIdRef.current === requestId) setCurrentStatus('idle');
                return;
            }

            streamRef.current = localStream;
            localContext = new AudioContext() as AudioContextWithState;
            contextRef.current = localContext;
            if (localContext.resume) await localContext.resume();
            if (requestIdRef.current !== requestId || !enabledRef.current) {
                if (streamRef.current === localStream && contextRef.current === localContext) {
                    releaseAudio();
                } else {
                    stopSingingScoreStream(localStream);
                    closeSingingScoreContext(localContext);
                }
                return;
            }

            const analyser = localContext.createAnalyser();
            analyser.fftSize = 2_048;
            const source = localContext.createMediaStreamSource(localStream);
            source.connect(analyser);
            const buffer = new Float32Array(analyser.fftSize);
            startedAtRef.current = performance.now();
            setCurrentStatus('recording');

            const tick = () => {
                if (requestIdRef.current !== requestId || statusRef.current !== 'recording') return;
                analyser.getFloatTimeDomainData(buffer);
                const estimate = estimatePitch(buffer, localContext!.sampleRate);
                if (estimate) {
                    samplesRef.current.push({
                        atMs: startTimeMsRef.current + (performance.now() - startedAtRef.current),
                        frequencyHz: estimate.frequencyHz,
                        confidence: estimate.confidence,
                    });
                    if (samplesRef.current.length > MAX_SAMPLES) samplesRef.current.shift();
                }
                animationFrameRef.current = window.requestAnimationFrame(tick);
            };
            animationFrameRef.current = window.requestAnimationFrame(tick);
        } catch {
            if (streamRef.current === localStream || contextRef.current === localContext) {
                releaseAudio();
            } else {
                stopSingingScoreStream(localStream);
                closeSingingScoreContext(localContext);
            }
            samplesRef.current = [];
            if (requestIdRef.current !== requestId) return;
            const message = 'microphone_denied';
            setError(message);
            setCurrentStatus('error');
            onErrorRef.current?.(message);
        }
    }, [releaseAudio, setCurrentStatus]);

    const reset = useCallback(() => {
        requestIdRef.current += 1;
        releaseAudio();
        samplesRef.current = [];
        setResult(null);
        setError(null);
        setCurrentStatus('idle');
    }, [releaseAudio, setCurrentStatus]);

    useEffect(() => {
        if (!enabled && (status === 'starting' || status === 'recording')) reset();
    }, [enabled, reset, status]);

    useEffect(() => {
        return () => {
            requestIdRef.current += 1;
            releaseAudio();
            samplesRef.current = [];
        };
    }, [releaseAudio]);

    return { status, start, stop, reset, result, error };
}
