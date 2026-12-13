'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Car, LoaderCircle, Pause, Play, Radio } from 'lucide-react';
import { QRCode } from 'react-qrcode-logo';

import type { YouTubeVideo } from '@vkara/youtube';
import { resolveRoomPasswordForShare } from '@vkara/room';
import { useCurrentLocale, useScopedI18n } from '@/locales/client';
import { useWebSocket } from '@/providers/websocket-provider';
import { useYouTubeStore } from '@/store/youtubeStore';
import { getOrCreateDeviceId } from '@/lib/device-id';
import { generateShareableUrl } from '@/lib/room-share';
import { isRoomHost } from '@/lib/room-permissions';
import {
    buildCarMusicQueuePayload,
    buildCarModeMediaArtwork,
    getCarModePrewarmVideo,
    isCarModeFastSwitchEnabled,
    parseCarMusicQueue,
    parseCarMusicStatus,
    requestCarMusicSkip,
    resolveCarMusicHlsRecoveryAction,
    resolveCarMusicAudioUrl,
    resolveCarMusicBrowserApiUrl,
    resolveCarMusicWebRtcUrl,
    shouldUseCarMusicWebRtc,
    shouldPollCarModeMusic,
    shouldFastSwitchCarMusic,
} from '@/lib/car-mode-music';
import { WhepAudioReader } from '@/lib/whep-audio-reader';
import { Button } from '@/components/ui/button';

const STATUS_POLL_MS = 5_000;
const CAR_MODE_SKIP_COOLDOWN_MS = 10_000;

type BridgePhase = 'waiting' | 'ready' | 'error';
type BridgeTransport = 'hls' | 'webrtc';

type CarModeRoomState = {
    roomId: string | null;
    playingNow: YouTubeVideo | null;
    videoQueue: YouTubeVideo[];
    roomIsPlaying: boolean;
    isHost: boolean;
};

function getMediaSession(): MediaSession | null {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
        return null;
    }
    return navigator.mediaSession;
}

function readRoomQrDataUrl(canvasId: string | null): string | null {
    if (!canvasId) return null;

    const canvas = document.getElementById(canvasId);
    if (!(canvas instanceof HTMLCanvasElement)) return null;

    try {
        const dataUrl = canvas.toDataURL('image/png');
        return dataUrl.startsWith('data:image/') ? dataUrl : null;
    } catch {
        return null;
    }
}

export function CarModeAudioPlayer({ enabled }: { enabled: boolean }) {
    const t = useScopedI18n('youtubePage');
    const locale = useCurrentLocale();
    const room = useYouTubeStore((state) => state.room);
    const { ensureConnectedAndSend } = useWebSocket();
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const hlsRef = useRef<import('hls.js').default | null>(null);
    const webrtcRef = useRef<WhepAudioReader | null>(null);
    const roomStateRef = useRef<CarModeRoomState>({
        roomId: null,
        playingNow: null,
        videoQueue: [],
        roomIsPlaying: false,
        isHost: false,
    });
    const enabledRef = useRef(enabled);
    const lastRemoteVideoIdRef = useRef<string | null>(null);
    const lastAdvancedRoomVideoIdRef = useRef<string | null>(null);
    const queuedVideoIdsRef = useRef(new Set<string>());
    const enqueueInFlightRef = useRef(new Set<string>());
    const lastSkipRequestedAtRef = useRef(0);
    const skipInFlightRef = useRef(false);
    const userActivatedRef = useRef(false);

    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [audioTransport, setAudioTransport] = useState<BridgeTransport>('webrtc');
    const [phase, setPhase] = useState<BridgePhase>('waiting');
    const [userActivated, setUserActivated] = useState(false);
    const [isAudioPlaying, setIsAudioPlaying] = useState(false);
    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const roomShareUrl = room?.id
        ? generateShareableUrl({
              roomId: room.id,
              password: resolveRoomPasswordForShare(room.password),
              locale,
          })
        : null;
    const roomQrCanvasId = room?.id ? `car-mode-room-qr-${room.id}` : null;
    const firstQueuedVideoId = room?.videoQueue?.[0]?.id;
    const [roomQrDataUrl, setRoomQrDataUrl] = useState<string | null>(null);

    const deviceId = getOrCreateDeviceId();
    const roomState: CarModeRoomState = {
        roomId: room?.id ?? null,
        playingNow: room?.playingNow ?? null,
        videoQueue: room?.videoQueue ?? [],
        roomIsPlaying: room?.isPlaying ?? false,
        isHost: isRoomHost(room, deviceId),
    };
    roomStateRef.current = roomState;
    enabledRef.current = enabled;

    useEffect(() => {
        setRoomQrDataUrl(null);
        if (!enabled || !roomQrCanvasId || !roomShareUrl) {
            return;
        }

        let cancelled = false;
        let attempts = 0;
        let frame = 0;
        const capture = () => {
            if (cancelled) return;
            const dataUrl = readRoomQrDataUrl(roomQrCanvasId);
            if (dataUrl || attempts >= 60) {
                setRoomQrDataUrl(dataUrl);
                return;
            }
            attempts += 1;
            frame = window.requestAnimationFrame(capture);
        };
        frame = window.requestAnimationFrame(capture);

        return () => {
            cancelled = true;
            window.cancelAnimationFrame(frame);
        };
    }, [enabled, roomQrCanvasId, roomShareUrl]);

    const queueCurrentTrack = useCallback(async (video: YouTubeVideo): Promise<boolean> => {
        const videoId = video.id;
        if (
            queuedVideoIdsRef.current.has(videoId) ||
            enqueueInFlightRef.current.has(videoId)
        ) {
            return true;
        }

        enqueueInFlightRef.current.add(videoId);
        try {
            const response = await fetch(
                `${resolveCarMusicBrowserApiUrl()}/queue`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(buildCarMusicQueuePayload(video)),
                    cache: 'no-store',
                },
            );
            if (!response.ok) {
                return false;
            }
            queuedVideoIdsRef.current.add(videoId);
            return true;
        } catch {
            return false;
        } finally {
            enqueueInFlightRef.current.delete(videoId);
        }
    }, []);

    const syncMusicStatus = useCallback(async () => {
        if (!enabledRef.current) return;

        const { roomId, playingNow, videoQueue, isHost } = roomStateRef.current;
        if (!roomId || !playingNow) {
            setAudioUrl(null);
            setPhase('waiting');
            setStatusMessage(null);
            return;
        }

        try {
            const baseUrl = resolveCarMusicBrowserApiUrl();
            const statusResponse = await fetch(`${baseUrl}/brave/status`, {
                cache: 'no-store',
            });
            if (!statusResponse.ok) {
                throw new Error(`status_${statusResponse.status}`);
            }
            const status = parseCarMusicStatus(await statusResponse.json());
            if (!status) {
                throw new Error('invalid_status');
            }

            const remoteVideoId = status.current?.videoId ?? null;
            const previousRemoteVideoId = lastRemoteVideoIdRef.current;
            lastRemoteVideoIdRef.current = remoteVideoId;

            // Mirror a natural SureRod transition before repairing the old room
            // track; otherwise the repair/skip path can cancel the prewarmed song.
            if (
                isHost &&
                remoteVideoId &&
                remoteVideoId !== playingNow.id &&
                (previousRemoteVideoId === playingNow.id ||
                    lastAdvancedRoomVideoIdRef.current === playingNow.id)
            ) {
                if (previousRemoteVideoId === playingNow.id) {
                    lastAdvancedRoomVideoIdRef.current = playingNow.id;
                    ensureConnectedAndSend({
                        type: 'nextVideo',
                        expectedPlayingVideoId: playingNow.id,
                    });
                }
                return;
            }

            const queueResponse = isHost
                ? await fetch(`${baseUrl}/queue`, { cache: 'no-store' })
                : null;
            const queue = queueResponse?.ok
                ? parseCarMusicQueue(await queueResponse.json())
                : null;
            const isTrackQueued = (videoId: string) =>
                queuedVideoIdsRef.current.has(videoId) ||
                queue?.current?.videoId === videoId ||
                queue?.queued.some((track) => track.videoId === videoId) === true;
            const prewarmVideo = getCarModePrewarmVideo(playingNow, videoQueue);
            let currentTrackQueued = remoteVideoId === playingNow.id || isTrackQueued(playingNow.id);

            if (isHost && !currentTrackQueued) {
                currentTrackQueued = await queueCurrentTrack(playingNow);
            }

            // Queue the next room song while the current song is still playing.
            if (isHost && prewarmVideo && !isTrackQueued(prewarmVideo.id)) {
                void queueCurrentTrack(prewarmVideo);
            }

            // The status transport is authoritative. A private HLS URL is not a
            // WebRTC signal; falling back to WHEP here creates a dead/stuttering
            // audio attachment when the VM is currently publishing HLS.
            const useWebRtc = shouldUseCarMusicWebRtc(status);
            const playableAudioUrl = useWebRtc
                ? resolveCarMusicWebRtcUrl(status.webrtcUrl)
                : resolveCarMusicAudioUrl(status.audioUrl, baseUrl);
            if (remoteVideoId === playingNow.id && playableAudioUrl) {
                setAudioUrl(playableAudioUrl);
                setAudioTransport(useWebRtc ? 'webrtc' : 'hls');
                setPhase('ready');
                setStatusMessage(null);
                return;
            }

            setAudioUrl(null);
            setAudioTransport('webrtc');
            setPhase('waiting');
            setStatusMessage(
                isHost ? t('carModeAudioPreparing') : t('carModeAudioWaitingForHost'),
            );

            if (!isHost) return;

            if (!currentTrackQueued) {
                setPhase('error');
                setStatusMessage(t('carModeAudioUnavailable'));
                return;
            }

            if (
                deviceId &&
                isCarModeFastSwitchEnabled() &&
                shouldFastSwitchCarMusic({
                    currentVideoId: remoteVideoId,
                    roomVideoId: playingNow.id,
                    paused: status.paused,
                }) &&
                !skipInFlightRef.current &&
                Date.now() - lastSkipRequestedAtRef.current >= CAR_MODE_SKIP_COOLDOWN_MS
            ) {
                skipInFlightRef.current = true;
                lastSkipRequestedAtRef.current = Date.now();
                try {
                    await requestCarMusicSkip(baseUrl, deviceId);
                } finally {
                    skipInFlightRef.current = false;
                }
            }
        } catch {
            setAudioUrl(null);
            setPhase('error');
            setStatusMessage(t('carModeAudioUnavailable'));
        }
    }, [deviceId, ensureConnectedAndSend, queueCurrentTrack, t]);

    useEffect(() => {
        if (!enabled) {
            setAudioUrl(null);
            setPhase('waiting');
            setStatusMessage(null);
            setIsAudioPlaying(false);
            lastRemoteVideoIdRef.current = null;
            lastAdvancedRoomVideoIdRef.current = null;
            lastSkipRequestedAtRef.current = 0;
            skipInFlightRef.current = false;
            queuedVideoIdsRef.current.clear();
            userActivatedRef.current = false;
            setUserActivated(false);
            audioRef.current?.pause();
            audioRef.current?.removeAttribute('src');
            audioRef.current?.load();
            if (audioRef.current) {
                audioRef.current.srcObject = null;
            }
            webrtcRef.current?.close();
            webrtcRef.current = null;
            hlsRef.current?.destroy();
            hlsRef.current = null;
            return;
        }

        lastRemoteVideoIdRef.current = null;
        lastAdvancedRoomVideoIdRef.current = null;
        const pollMusicStatus = () => {
            if (
                shouldPollCarModeMusic({
                    enabled,
                    userActivated: userActivatedRef.current,
                })
            ) {
                void syncMusicStatus();
            }
        };
        pollMusicStatus();
        const interval = window.setInterval(pollMusicStatus, STATUS_POLL_MS);
        return () => window.clearInterval(interval);
    }, [enabled, room?.playingNow?.id, firstQueuedVideoId, syncMusicStatus]);

    useEffect(() => {
        if (!enabled || !audioUrl || !audioRef.current) {
            return;
        }

        let cancelled = false;
        const audio = audioRef.current;

        const detachAudio = () => {
            hlsRef.current?.destroy();
            hlsRef.current = null;
            webrtcRef.current?.close();
            webrtcRef.current = null;
            audio.pause();
            audio.srcObject = null;
            audio.removeAttribute('src');
            audio.load();
        };

        const attachAudio = async () => {
            try {
                detachAudio();
                const { default: Hls } = await import('hls.js');
                if (cancelled) return;

                const playAttachedAudio = async () => {
                    if (
                        cancelled ||
                        !userActivatedRef.current ||
                        !roomStateRef.current.roomIsPlaying
                    ) {
                        return;
                    }

                    // The WebRTC handshake can finish after the transient user
                    // activation window. Start muted so mobile browsers allow
                    // playback, then unmute once the media element is running.
                    audio.muted = true;
                    try {
                        await audio.play();
                        if (
                            !cancelled &&
                            userActivatedRef.current &&
                            roomStateRef.current.roomIsPlaying
                        ) {
                            audio.muted = false;
                        }
                    } catch {
                        // The visible play button remains available for a fresh
                        // user gesture when the browser still blocks autoplay.
                    }
                };

                if (audioTransport === 'webrtc') {
                    const reader = new WhepAudioReader(audioUrl, {
                        onTrack: (event) => {
                            if (cancelled || webrtcRef.current !== reader) return;
                            audio.srcObject =
                                event.streams[0] ?? new MediaStream([event.track]);
                            void playAttachedAudio();
                        },
                        onError: () => {
                            if (cancelled || webrtcRef.current !== reader) return;
                            setPhase('waiting');
                            setStatusMessage(t('carModeAudioPreparing'));
                            setAudioUrl(null);
                        },
                    });
                    webrtcRef.current = reader;
                    await reader.connect();
                    await playAttachedAudio();
                    return;
                }

                if (Hls.isSupported()) {
                    const hls = new Hls({
                        liveSyncDurationCount: 3,
                        liveMaxLatencyDurationCount: 6,
                        maxBufferLength: 24,
                        maxMaxBufferLength: 30,
                        backBufferLength: 0,
                        enableWorker: true,
                        lowLatencyMode: false,
                    });
                    hlsRef.current = hls;
                    hls.loadSource(audioUrl);
                    hls.attachMedia(audio);
                    hls.on(Hls.Events.MANIFEST_PARSED, () => {
                        void playAttachedAudio();
                    });
                    hls.on(Hls.Events.ERROR, (_event, data) => {
                        const action = resolveCarMusicHlsRecoveryAction(data);
                        if (action === 'restartLoad') {
                            setPhase('waiting');
                            setStatusMessage(t('carModeAudioPreparing'));
                            hls.startLoad();
                        } else if (action === 'recoverMedia') {
                            setPhase('waiting');
                            setStatusMessage(t('carModeAudioPreparing'));
                            hls.recoverMediaError();
                        } else if (action === 'fail') {
                            setPhase('error');
                            setStatusMessage(t('carModeAudioUnavailable'));
                            setAudioUrl(null);
                        }
                    });
                    return;
                }

                if (audio.canPlayType('application/vnd.apple.mpegurl')) {
                    audio.src = audioUrl;
                    audio.load();
                    return;
                }

                setPhase('error');
                setStatusMessage(t('carModeAudioUnsupported'));
            } catch {
                if (!cancelled) {
                    setAudioUrl(null);
                    setPhase('waiting');
                    setStatusMessage(t('carModeAudioPreparing'));
                }
            }
        };

        void attachAudio();
        return () => {
            cancelled = true;
            detachAudio();
        };
    }, [audioTransport, audioUrl, enabled, t]);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio || !enabled || !userActivated || !audioUrl) return;

        if (roomStateRef.current.roomIsPlaying) {
            void audio.play().catch(() => {
                setPhase('waiting');
                setStatusMessage(t('carModeAudioStartHint'));
            });
        } else {
            audio.pause();
        }
    }, [audioUrl, enabled, room?.isPlaying, t, userActivated]);

    useEffect(() => {
        const resumeAudio = () => {
            if (
                document.visibilityState !== 'visible' ||
                !userActivatedRef.current ||
                !roomStateRef.current.roomIsPlaying
            ) {
                return;
            }
            void audioRef.current?.play().catch(() => undefined);
        };

        document.addEventListener('visibilitychange', resumeAudio);
        window.addEventListener('pageshow', resumeAudio);
        return () => {
            document.removeEventListener('visibilitychange', resumeAudio);
            window.removeEventListener('pageshow', resumeAudio);
        };
    }, []);

    useEffect(() => {
        const mediaSession = getMediaSession();
        const playingNow = roomStateRef.current.playingNow;
        if (!enabled || !mediaSession || !playingNow) return;

        try {
            const qrDataUrl = readRoomQrDataUrl(roomQrCanvasId);
            mediaSession.metadata = new MediaMetadata({
                title: playingNow.title,
                artist: playingNow.channels?.[0]?.name ?? 'YouTube',
                album: 'คารารถ',
                artwork: buildCarModeMediaArtwork(roomQrDataUrl, qrDataUrl),
            });
        } catch {
            // Media Session is optional; audio playback remains usable when metadata is rejected.
        }

        const handlePlay = () => {
            userActivatedRef.current = true;
            setUserActivated(true);
            if (!audioUrl) {
                void syncMusicStatus();
            }
            void audioRef.current?.play().catch(() => undefined);
        };
        const handlePause = () => audioRef.current?.pause();
        const handleNext = () => {
            const current = roomStateRef.current;
            if (current.isHost && current.roomId) {
                ensureConnectedAndSend({ type: 'nextVideo' });
            }
        };

        const setActionHandler = (
            action: MediaSessionAction,
            handler: MediaSessionActionHandler | null,
        ) => {
            try {
                mediaSession.setActionHandler(action, handler);
            } catch {
                // Browsers may expose Media Session but omit individual actions.
            }
        };

        setActionHandler('play', handlePlay);
        setActionHandler('pause', handlePause);
        setActionHandler('nexttrack', handleNext);
        return () => {
            setActionHandler('play', null);
            setActionHandler('pause', null);
            setActionHandler('nexttrack', null);
            mediaSession.metadata = null;
        };
    }, [
        enabled,
        ensureConnectedAndSend,
        audioUrl,
        room?.playingNow?.id,
        roomQrCanvasId,
        roomQrDataUrl,
        syncMusicStatus,
    ]);

    const handleToggleAudio = useCallback(() => {
        userActivatedRef.current = true;
        setUserActivated(true);
        const audio = audioRef.current;
        if (!audio) return;

        if (!audioUrl) {
            void syncMusicStatus();
            return;
        }

        if (audio.paused) {
            audio.muted = false;
            void audio.play().catch(() => {
                setPhase('waiting');
                setStatusMessage(t('carModeAudioStartHint'));
            });
        } else {
            userActivatedRef.current = false;
            setUserActivated(false);
            audio.pause();
        }
    }, [audioUrl, syncMusicStatus, t]);

    const handleAudioPlay = useCallback(() => {
        setIsAudioPlaying(true);
        const mediaSession = getMediaSession();
        if (mediaSession) mediaSession.playbackState = 'playing';
    }, []);

    const handleAudioPause = useCallback(() => {
        setIsAudioPlaying(false);
        const mediaSession = getMediaSession();
        if (mediaSession) mediaSession.playbackState = 'paused';
    }, []);

    if (!enabled || !room?.id) {
        return null;
    }

    const label = !room.playingNow
        ? t('carModeAudioNoSong')
        : phase === 'error'
          ? (statusMessage ?? t('carModeAudioUnavailable'))
          : phase === 'ready' && userActivated
            ? t('carModeAudioReady')
            : (statusMessage ?? t('carModeAudioStart'));

    return (
        <>
            {roomShareUrl && roomQrCanvasId ? (
                <div
                    className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden"
                    aria-hidden="true"
                >
                    <QRCode
                        id={roomQrCanvasId}
                        value={roomShareUrl}
                        size={320}
                        qrStyle="dots"
                        eyeRadius={7}
                        quietZone={6}
                        ecLevel="M"
                    />
                </div>
            ) : null}
            <div className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center sm:inset-x-auto sm:right-4 sm:w-[min(24rem,calc(100vw-2rem))]">
                <div className="pointer-events-auto flex w-full items-center gap-3 rounded-2xl border bg-background/95 px-3 py-2 shadow-xl backdrop-blur supports-[backdrop-filter]:bg-background/80">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    {phase === 'waiting' ? (
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                        <Radio className="h-4 w-4" aria-hidden />
                    )}
                </div>
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 text-xs font-semibold">
                        <Car className="h-3.5 w-3.5" aria-hidden />
                        {t('carModeAudioTitle')}
                    </p>
                    <p className="truncate text-xs text-muted-foreground" aria-live="polite">
                        {label}
                    </p>
                </div>
                <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="h-10 w-10 shrink-0 rounded-full"
                    onClick={handleToggleAudio}
                    disabled={!room.playingNow}
                    aria-label={isAudioPlaying ? t('pause') : t('carModeAudioPlay')}
                >
                    {isAudioPlaying ? (
                        <Pause className="h-4 w-4" fill="currentColor" aria-hidden />
                    ) : (
                        <Play className="h-4 w-4" fill="currentColor" aria-hidden />
                    )}
                </Button>
                <audio
                    ref={audioRef}
                    className="sr-only"
                    preload="none"
                    playsInline
                    onPlay={handleAudioPlay}
                    onPause={handleAudioPause}
                    onError={() => {
                        setPhase('error');
                        setStatusMessage(t('carModeAudioUnavailable'));
                    }}
                />
                </div>
            </div>
        </>
    );
}
