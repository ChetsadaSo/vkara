'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
    scoreSinging,
    type PitchSample,
    type ReferenceMelody,
    type SingingScore,
} from '@vkara/singing-score';

import { estimatePitch } from '@/lib/pitch-detection';

export type SingingScoreStatus = 'idle' | 'starting' | 'recording' | 'completed' | 'error';

type UseSingingScoreOptions = {
    reference: ReferenceMelody | null;
    startTimeMs: number;
    latencyMs: number;
    enabled?: boolean;
    onResult?: (result: SingingScore) => void;
    onError?: (message: string) => void;
};

type AudioContextWithState = AudioContext & {
    resume?: () => Promise<void>;
};

const MAX_SAMPLES = 20_000;

type StoppableMediaStream = {
    getTracks: () => Array<{ stop: () => void }>;
};

export function stopSingingScoreStream(stream: StoppableMediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
}

export function useSingingScore({
    reference,
    startTimeMs,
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
    const startTimeMsRef = useRef(startTimeMs);
    const latencyMsRef = useRef(latencyMs);
    const enabledRef = useRef(enabled);
    const onResultRef = useRef(onResult);
    const onErrorRef = useRef(onError);

    useEffect(() => {
        statusRef.current = status;
    }, [status]);
    useEffect(() => {
        referenceRef.current = reference;
        startTimeMsRef.current = startTimeMs;
        latencyMsRef.current = latencyMs;
        enabledRef.current = enabled;
        onResultRef.current = onResult;
        onErrorRef.current = onError;
    }, [enabled, latencyMs, onError, onResult, reference, startTimeMs]);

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
        if (context && context.state !== 'closed') {
            void context.close().catch(() => undefined);
        }
    }, []);

    const finish = useCallback(() => {
        releaseAudio();
        const currentReference = referenceRef.current;
        if (!currentReference) {
            setCurrentStatus('completed');
            return null;
        }
        const nextResult = scoreSinging(currentReference, samplesRef.current, {
            latencyMs: latencyMsRef.current,
        });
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
        if (
            !enabledRef.current ||
            !referenceRef.current ||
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

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                },
            });
            if (requestIdRef.current !== requestId || !enabledRef.current) {
                stopSingingScoreStream(stream);
                if (requestIdRef.current === requestId) setCurrentStatus('idle');
                return;
            }

            streamRef.current = stream;
            const context = new AudioContext() as AudioContextWithState;
            if (context.resume) await context.resume();
            const analyser = context.createAnalyser();
            analyser.fftSize = 2_048;
            const source = context.createMediaStreamSource(stream);
            source.connect(analyser);
            const buffer = new Float32Array(analyser.fftSize);
            contextRef.current = context;
            startedAtRef.current = performance.now();
            setCurrentStatus('recording');

            const tick = () => {
                if (requestIdRef.current !== requestId || statusRef.current !== 'recording') return;
                analyser.getFloatTimeDomainData(buffer);
                const estimate = estimatePitch(buffer, context.sampleRate);
                if (estimate) {
                    samplesRef.current.push({
                        atMs:
                            startTimeMsRef.current +
                            (performance.now() - startedAtRef.current),
                        frequencyHz: estimate.frequencyHz,
                        confidence: estimate.confidence,
                    });
                    if (samplesRef.current.length > MAX_SAMPLES) samplesRef.current.shift();
                }
                animationFrameRef.current = window.requestAnimationFrame(tick);
            };
            animationFrameRef.current = window.requestAnimationFrame(tick);
        } catch {
            releaseAudio();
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
        };
    }, [releaseAudio]);

    return { status, start, stop, reset, result, error };
}
