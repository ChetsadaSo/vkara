'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';

import { Maximize2, Minimize2, Settings } from 'lucide-react';
import { LayoutGroup } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';

import type { CaptionTrack } from '@vkara/youtube';
import type { KaraokeQueueItem } from '@vkara/room';
import { getVideoThumbnailSrcSet, getVideoThumbnailUrl } from '@vkara/tiktok';
import { useYouTubeStore } from '@/store/youtubeStore';
import { DEFAULT_CAPTION_LANGUAGE } from '@vkara/youtube';
import { needsPlaybackSeekCorrection } from '@vkara/room';
import { useCurrentLocale, useScopedI18n } from '@/locales/client';
import { NEXT_VIDEO_COUNTDOWN_SECONDS, useCountdownStore } from '@/store/countdownTimersStore';
import { useWebSocket } from '@/providers/websocket-provider';
import {
    applyYoutubeCaptions,
    shouldSyncYoutubeCaptionTracks,
    listYoutubeCaptionTracks,
    scheduleCaptionTrackSync,
} from '@/lib/youtube-captions';
import {
    applyPlaybackIntent,
    hasPlaybackIntentChanged,
    isTikTokPlayback,
    type PlaybackIntentSnapshot,
} from '@/lib/active-playback';
import {
    applyPreferredPlaybackQuality,
    applyRoomPlaybackToPlayer,
    clearPlaybackBroadcastSuppression,
    isPlayerActuallyPlaying,
    isYoutubePlaybackIntentState,
    isYoutubePlayerUsable,
    loadTrackOnPlayer,
    shouldSuppressPlaybackBroadcast,
    shouldIgnoreYoutubePauseWhileHidden,
    markServerPlaybackCommand,
} from '@/lib/youtube-playback-sync';
import { isTikTokPhotoPost, isVideoLive } from '@vkara/tiktok';
import { cn } from '@/lib/utils';
import type { YouTubeStoreLayoutMode } from '@/store/youtubeStore';

import { CountdownTimer } from '@/components/countdown-timer';
import { VideoChannels } from '@/components/video-channels';
import { Button } from '@/components/ui/button';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ControlsStageThumbnail } from './ControlsStageThumbnail';
import { LayoutModeSwitch, RECOVERY_MODE_CHOICES } from '@/components/layout-mode-switch';
import { useViewportWidth } from '@/hooks/use-viewport-layout';
import { shouldShowModeRecoveryBar, TV_MIN_WIDTH_PX } from '@/lib/layout-mode';
import { TvIdleLayoutSwitch } from './TvIdleLayoutSwitch';
import { TvPlayerQrZone } from './TvPlayerQrZone';
import { TvCarModeScreen } from '@/components/pages/tv/tv-car-mode-screen';
import { TvRoomLobby } from './TvRoomLobby';
import { PlayerEmbedSurfaceMemo } from '@/components/player/player-embed-surface';
import {
    isCssDocumentFullscreen,
    isCssFullscreenElement,
    toggleDocumentFullscreen,
    toggleElementFullscreen,
} from '@/lib/tv-fullscreen';
import { shouldShowTvIdleQr } from '@/lib/tv-player-qr';

/** Stable fallbacks — `?? []` in selectors creates new refs and loops with useShallow. */
const EMPTY_VIDEO_QUEUE: KaraokeQueueItem[] = [];
const EMPTY_CAPTION_TRACKS: CaptionTrack[] = [];

type PlayerColumnProps = {
    effectiveLayoutMode: YouTubeStoreLayoutMode;
    isTvViewport: boolean;
    hasFinePointer: boolean;
    onOpenQueueAction: () => void;
    onOpenSettingsAction: () => void;
    onSettingsPrefetchAction?: () => void;
};

function PlayerColumnInner({
    effectiveLayoutMode,
    isTvViewport,
    hasFinePointer,
    onOpenQueueAction,
    onOpenSettingsAction,
    onSettingsPrefetchAction: onSettingsPrefetch,
}: PlayerColumnProps) {
    const {
        playingNow,
        roomId,
        roomPassword,
        roomIsPlaying,
        currentTime,
        videoQueue,
        showQRInPlayer,
        carMode,
        captionsEnabled,
        captionsLanguage,
        captionTracks,
        captionTracksVideoId,
        volume,
        tvSuppressAutoCreate,
        setPlayer,
        setVolume,
        nextVideo,
        setIsPlaying,
    } = useYouTubeStore(
        useShallow((s) => ({
            playingNow: s.room?.playingNow,
            roomId: s.room?.id,
            roomPassword: s.room?.password,
            roomIsPlaying: s.room?.isPlaying ?? false,
            currentTime: s.room?.currentTime ?? 0,
            videoQueue: s.room?.videoQueue ?? EMPTY_VIDEO_QUEUE,
            showQRInPlayer: s.room?.showQRInPlayer ?? true,
            carMode: s.room?.carMode ?? false,
            captionsEnabled: s.room?.captionsEnabled ?? false,
            captionsLanguage: s.room?.captionsLanguage ?? DEFAULT_CAPTION_LANGUAGE,
            captionTracks: s.room?.captionTracks ?? EMPTY_CAPTION_TRACKS,
            captionTracksVideoId: s.room?.captionTracksVideoId,
            volume: s.volume,
            tvSuppressAutoCreate: s.tvSuppressAutoCreate,
            setPlayer: s.setPlayer,
            setVolume: s.setVolume,
            nextVideo: s.nextVideo,
            setIsPlaying: s.setIsPlaying,
        })),
    );
    const t = useScopedI18n('youtubePage');
    const locale = useCurrentLocale();
    const { shouldShowTimer, setShouldShowTimer, cancelCountdown, resetCountdown } =
        useCountdownStore(
            useShallow((state) => ({
                shouldShowTimer: state.shouldShowTimer,
                setShouldShowTimer: state.setShouldShowTimer,
                cancelCountdown: state.cancelCountdown,
                resetCountdown: state.reset,
            })),
        );
    const { ensureConnectedAndSend } = useWebSocket();

    const skippedUnplayableRef = useRef<string | null>(null);
    const endedForVideoIdRef = useRef<string | null>(null);
    const captionSyncCleanupRef = useRef<(() => void) | null>(null);
    const prevPlayingNowIdRef = useRef<string | null>(null);
    const playbackIntentRef = useRef<PlaybackIntentSnapshot | null>(null);
    /** Frozen `videoId` prop — track advances use `loadVideoById`, not react-youtube reset. */
    const embedSeedVideoIdRef = useRef<string | null>(null);
    /** Keep the YouTube iframe mounted (hidden) while TikTok plays so mixed queues can resume. */
    const [youtubeEmbedMounted, setYoutubeEmbedMounted] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isCssFullscreen, setIsCssFullscreen] = useState(false);
    const playerSurfaceRef = useRef<HTMLDivElement | null>(null);
    const wasFullscreenRef = useRef(false);
    const fullscreenExitActionRef = useRef<(() => void) | null>(null);

    const showsPlayer = effectiveLayoutMode === 'player' || effectiveLayoutMode === 'both';
    const isCarMode = Boolean(carMode && roomId);
    const isTvPlayerIdle = Boolean(isTvViewport && showsPlayer && (!playingNow || isCarMode));
    const isTvIdle = shouldShowTvIdleQr({ isTvPlayerIdle, roomId, isCarMode });
    const isBothIdleLayout = effectiveLayoutMode === 'both' && isTvIdle;
    const showPlayerSettingsButton =
        effectiveLayoutMode === 'player' && !isTvPlayerIdle && !isCarMode && hasFinePointer;
    const showPlayerFullscreenButton =
        effectiveLayoutMode !== 'remote' && !isTvPlayerIdle && !isCarMode && Boolean(playingNow);

    const viewportWidth = useViewportWidth();
    const useCompactPlayerControls = viewportWidth > 0 && viewportWidth < 520;
    const isNarrowViewport = viewportWidth > 0 && viewportWidth < TV_MIN_WIDTH_PX;
    const showRecoveryModeBar = shouldShowModeRecoveryBar({
        effectiveLayoutMode,
        isNarrowViewport,
        isFullscreen,
        hasPlayerContent: isTvPlayerIdle || Boolean(playingNow),
    });
    const showCornerTvSwitch =
        isTvPlayerIdle && hasFinePointer && !isNarrowViewport && !showRecoveryModeBar;

    useEffect(() => {
        const syncFullscreenState = () => {
            const nextIsFullscreen = Boolean(document.fullscreenElement);
            const didExitFullscreen = wasFullscreenRef.current && !nextIsFullscreen;

            wasFullscreenRef.current = nextIsFullscreen;
            setIsFullscreen(nextIsFullscreen);

            if (didExitFullscreen) {
                const openAction = fullscreenExitActionRef.current ?? onOpenQueueAction;
                fullscreenExitActionRef.current = null;
                openAction();
            }
        };

        syncFullscreenState();
        document.addEventListener('fullscreenchange', syncFullscreenState);
        return () => document.removeEventListener('fullscreenchange', syncFullscreenState);
    }, [onOpenQueueAction]);

    const openPanelAfterFullscreenExit = useCallback((openAction: () => void) => {
        const playerSurface = playerSurfaceRef.current;
        const hasCssFullscreen =
            isCssFullscreenElement(playerSurface) || isCssDocumentFullscreen(document);

        if (document.fullscreenElement || hasCssFullscreen) {
            fullscreenExitActionRef.current = openAction;
            const toggle =
                playerSurface && isCssFullscreenElement(playerSurface)
                    ? toggleElementFullscreen(playerSurface)
                    : toggleDocumentFullscreen();
            void toggle.then((isFullscreenAfterToggle) => {
                setIsCssFullscreen(false);
                setIsFullscreen(isFullscreenAfterToggle);
                if (
                    !isFullscreenAfterToggle &&
                    !document.fullscreenElement &&
                    fullscreenExitActionRef.current === openAction
                ) {
                    fullscreenExitActionRef.current = null;
                    openAction();
                }
            });
            return;
        }
        openAction();
    }, []);

    const handleOpenSettings = useCallback(() => {
        openPanelAfterFullscreenExit(onOpenSettingsAction);
    }, [onOpenSettingsAction, openPanelAfterFullscreenExit]);

    const handleToggleFullscreen = useCallback(() => {
        const playerSurface = playerSurfaceRef.current;
        const isCurrentlyFullscreen = Boolean(document.fullscreenElement);

        fullscreenExitActionRef.current = isCurrentlyFullscreen ? onOpenQueueAction : null;

        const toggle = playerSurface
            ? toggleElementFullscreen(playerSurface)
            : toggleDocumentFullscreen();
        void toggle.then((isFullscreenAfterToggle) => {
            setIsCssFullscreen(Boolean(playerSurface && isCssFullscreenElement(playerSurface)));
            setIsFullscreen(isFullscreenAfterToggle);
            if (
                !isFullscreenAfterToggle &&
                !document.fullscreenElement &&
                fullscreenExitActionRef.current === onOpenQueueAction
            ) {
                fullscreenExitActionRef.current = null;
                onOpenQueueAction();
            }
        });
    }, [onOpenQueueAction]);

    useEffect(() => {
        resetCountdown();
        endedForVideoIdRef.current = null;
    }, [playingNow?.id, resetCountdown]);

    useEffect(() => {
        skippedUnplayableRef.current = null;
        captionSyncCleanupRef.current?.();
        captionSyncCleanupRef.current = null;
    }, [playingNow?.id]);

    const playingNowId = playingNow?.id;
    const isTikTokNow = isTikTokPlayback({ video: playingNow });

    useEffect(() => {
        if (effectiveLayoutMode === 'remote' || isCarMode) {
            return;
        }

        const resumeYoutubeAfterVisibility = () => {
            if (document.visibilityState !== 'visible') {
                return;
            }

            const currentRoom = useYouTubeStore.getState().room;
            if (
                !currentRoom?.isPlaying ||
                !playingNowId ||
                currentRoom.playingNow?.id !== playingNowId
            ) {
                return;
            }

            const player = useYouTubeStore.getState().player;
            if (!isYoutubePlayerUsable(player)) {
                return;
            }

            // Restore the shared play intent after iOS suspends the iframe. The helper only
            // calls playVideo when the embed is no longer actively playing.
            applyRoomPlaybackToPlayer(player, true);
        };

        document.addEventListener('visibilitychange', resumeYoutubeAfterVisibility);
        window.addEventListener('pageshow', resumeYoutubeAfterVisibility);

        return () => {
            document.removeEventListener('visibilitychange', resumeYoutubeAfterVisibility);
            window.removeEventListener('pageshow', resumeYoutubeAfterVisibility);
        };
    }, [effectiveLayoutMode, isCarMode, playingNowId]);

    useEffect(() => {
        if (effectiveLayoutMode === 'remote' || isCarMode) {
            return;
        }

        if (!roomId || !playingNowId) {
            playbackIntentRef.current = null;
            return;
        }

        const nextPlaybackIntent: PlaybackIntentSnapshot = {
            roomId,
            videoId: playingNowId,
            isTikTok: isTikTokNow,
            isPlaying: roomIsPlaying,
        };
        const previousPlaybackIntent = playbackIntentRef.current;
        playbackIntentRef.current = nextPlaybackIntent;

        if (!hasPlaybackIntentChanged(previousPlaybackIntent, nextPlaybackIntent)) {
            return;
        }

        if (isTikTokNow) {
            applyPlaybackIntent({
                video: playingNow,
                youtubePlayer: null,
                isPlaying: roomIsPlaying,
            });
            return;
        }
        const seedId = embedSeedVideoIdRef.current;
        if (seedId && playingNowId !== seedId) {
            return;
        }
        const player = useYouTubeStore.getState().player;
        if (!isYoutubePlayerUsable(player)) {
            return;
        }
        applyPlaybackIntent({
            video: playingNow,
            youtubePlayer: player,
            isPlaying: roomIsPlaying,
        });
    }, [effectiveLayoutMode, isCarMode, roomId, playingNowId, roomIsPlaying, isTikTokNow, playingNow]);

    const syncCaptionTracksFromPlayer = useCallback(
        (player: YT.Player) => {
            const currentRoom = useYouTubeStore.getState().room;
            const videoId = currentRoom?.playingNow?.id;
            if (!currentRoom?.id || !videoId) {
                return;
            }

            const tracks = listYoutubeCaptionTracks(player);
            if (
                !shouldSyncYoutubeCaptionTracks({
                    currentVideoId: currentRoom.captionTracksVideoId,
                    nextVideoId: videoId,
                    currentTracks: currentRoom.captionTracks ?? [],
                    nextTracks: tracks,
                })
            ) {
                return;
            }

            ensureConnectedAndSend({
                type: 'syncCaptionTracks',
                videoId,
                tracks,
            });
        },
        [ensureConnectedAndSend],
    );

    const applyTrackToPlayer = useCallback(
        (player: YT.Player, videoId: string) => {
            const currentRoom = useYouTubeStore.getState().room;
            const shouldPlay = currentRoom?.isPlaying ?? false;
            loadTrackOnPlayer(player, videoId, shouldPlay);
            applyPreferredPlaybackQuality(player);
            applyYoutubeCaptions(player, {
                enabled: currentRoom?.captionsEnabled ?? false,
                languageCode: currentRoom?.captionsLanguage ?? DEFAULT_CAPTION_LANGUAGE,
                tracks: currentRoom?.captionTracks ?? [],
            });
            captionSyncCleanupRef.current?.();
            captionSyncCleanupRef.current = scheduleCaptionTrackSync(
                player,
                syncCaptionTracksFromPlayer,
            );

            applyRoomPlaybackToPlayer(player, shouldPlay);
        },
        [syncCaptionTracksFromPlayer],
    );

    useEffect(() => {
        if (isCarMode || !playingNowId) {
            embedSeedVideoIdRef.current = null;
            prevPlayingNowIdRef.current = null;
            setYoutubeEmbedMounted(false);
            setPlayer(null);
            return;
        }

        if (isTikTokNow) {
            prevPlayingNowIdRef.current = playingNowId;
            return;
        }

        if (!youtubeEmbedMounted) {
            embedSeedVideoIdRef.current = playingNowId;
            prevPlayingNowIdRef.current = playingNowId;
            setYoutubeEmbedMounted(true);
            return;
        }

        const prevId = prevPlayingNowIdRef.current;
        prevPlayingNowIdRef.current = playingNowId;

        if (!prevId || prevId === playingNowId) {
            return;
        }

        const player = useYouTubeStore.getState().player;
        if (!isYoutubePlayerUsable(player)) {
            return;
        }

        applyTrackToPlayer(player, playingNowId);
    }, [isCarMode, playingNowId, isTikTokNow, youtubeEmbedMounted, applyTrackToPlayer, setPlayer]);

    useEffect(() => {
        if (isCarMode || !isTikTokNow || !youtubeEmbedMounted) {
            return;
        }

        const player = useYouTubeStore.getState().player;
        if (isYoutubePlayerUsable(player)) {
            applyRoomPlaybackToPlayer(player, false);
        }
    }, [isCarMode, isTikTokNow, youtubeEmbedMounted]);

    useEffect(() => {
        if (isCarMode) {
            return;
        }
        const player = useYouTubeStore.getState().player;
        if (!isYoutubePlayerUsable(player)) {
            return;
        }
        applyYoutubeCaptions(player, {
            enabled: captionsEnabled,
            languageCode: captionsLanguage,
            tracks: captionTracks,
        });
    }, [isCarMode, captionsEnabled, captionsLanguage, captionTracks, captionTracksVideoId]);

    const onPlayerReady = (event: YT.PlayerEvent) => {
        setPlayer(event.target);
        const { room: currentRoom, volume: storedVolume } = useYouTubeStore.getState();
        const targetVolume = Math.min(100, Math.max(0, currentRoom?.volume ?? storedVolume));
        event.target.setVolume(targetVolume);
        applyPreferredPlaybackQuality(event.target);
        applyYoutubeCaptions(event.target, {
            enabled: currentRoom?.captionsEnabled ?? false,
            languageCode: currentRoom?.captionsLanguage ?? DEFAULT_CAPTION_LANGUAGE,
            tracks: currentRoom?.captionTracks ?? [],
        });
        captionSyncCleanupRef.current?.();
        captionSyncCleanupRef.current = scheduleCaptionTrackSync(
            event.target,
            syncCaptionTracksFromPlayer,
        );
        if (targetVolume !== storedVolume) {
            setVolume(targetVolume);
        }

        const serverTime = currentRoom?.currentTime ?? 0;
        if (
            currentRoom?.playingNow &&
            serverTime > 0 &&
            needsPlaybackSeekCorrection(event.target.getCurrentTime(), serverTime)
        ) {
            markServerPlaybackCommand();
            event.target.seekTo(serverTime, true);
        }

        if (currentRoom?.playingNow) {
            applyRoomPlaybackToPlayer(event.target, currentRoom.isPlaying ?? false);
        }
    };

    const onPlayerStateChange = (event: YT.PlayerEvent) => {
        const playerState = event.target.getPlayerState();

        if (shouldIgnoreYoutubePauseWhileHidden(playerState)) {
            markServerPlaybackCommand();
            return;
        }

        if (effectiveLayoutMode !== 'remote' && roomId && !shouldSuppressPlaybackBroadcast()) {
            const serverPlaying = useYouTubeStore.getState().room?.isPlaying ?? false;

            if (isYoutubePlaybackIntentState(playerState)) {
                const playing = playerState === YT.PlayerState.PLAYING;
                if (serverPlaying !== playing) {
                    ensureConnectedAndSend({ type: playing ? 'play' : 'pause' });
                }
                setIsPlaying(playing);
            } else if (isPlayerActuallyPlaying(event.target) !== serverPlaying) {
                const playing = isPlayerActuallyPlaying(event.target);
                if (playing) {
                    ensureConnectedAndSend({ type: 'play' });
                } else {
                    ensureConnectedAndSend({ type: 'pause' });
                }
                setIsPlaying(playing);
            }
        }

        if (playerState === YT.PlayerState.PLAYING || playerState === YT.PlayerState.CUED) {
            syncCaptionTracksFromPlayer(event.target);
        }

        if (playerState === YT.PlayerState.PLAYING) {
            clearPlaybackBroadcastSuppression();
            applyPreferredPlaybackQuality(event.target);
            cancelCountdown();
        }

        if (playerState === YT.PlayerState.ENDED) {
            const current = useYouTubeStore.getState().room?.playingNow;
            if (!current || isVideoLive({ video: current })) {
                return;
            }
            endedForVideoIdRef.current = current.id;
            setShouldShowTimer(true);
        }
    };

    const onPlayerError = (event: YT.OnErrorEvent) => {
        const errorCode = event.data;
        const isEmbedBlocked = errorCode === 101 || errorCode === 150;
        const isMissingOrBroken = errorCode === 100 || errorCode === 5 || errorCode === 2;

        if (!isEmbedBlocked && !isMissingOrBroken) {
            return;
        }

        const currentVideoId = useYouTubeStore.getState().room?.playingNow?.id;
        if (!currentVideoId || !roomId) {
            return;
        }

        if (skippedUnplayableRef.current === currentVideoId) {
            return;
        }
        skippedUnplayableRef.current = currentVideoId;

        ensureConnectedAndSend({ type: 'skipUnplayableVideo', videoId: currentVideoId });
    };

    const handleVideoFinished = useCallback(() => {
        const currentRoom = useYouTubeStore.getState().room;
        const endedForId = endedForVideoIdRef.current;

        if (!endedForId || currentRoom?.playingNow?.id !== endedForId) {
            cancelCountdown();
            endedForVideoIdRef.current = null;
            return;
        }

        endedForVideoIdRef.current = null;

        if (currentRoom) {
            ensureConnectedAndSend({
                type: 'videoFinished',
                expectedPlayingVideoId: endedForId,
            });
        } else {
            nextVideo();
        }
    }, [cancelCountdown, ensureConnectedAndSend, nextVideo]);

    const handleEmbedEnded = useCallback(() => {
        const current = useYouTubeStore.getState().room?.playingNow;
        if (!current) {
            return;
        }
        endedForVideoIdRef.current = current.id;
        setShouldShowTimer(true);
    }, [setShouldShowTimer]);

    const handleSkipUnplayable = useCallback(
        (videoId: string) => {
            if (!roomId) {
                return;
            }
            if (skippedUnplayableRef.current === videoId) {
                return;
            }
            skippedUnplayableRef.current = videoId;
            ensureConnectedAndSend({ type: 'skipUnplayableVideo', videoId });
        },
        [ensureConnectedAndSend, roomId],
    );

    const playerSurface = (
        <div
            ref={playerSurfaceRef}
            className={cn(
                'relative isolate h-full w-full',
                isCssFullscreen && 'vkara-css-fullscreen',
            )}
        >
            {isCarMode && roomId ? (
                <TvCarModeScreen
                    roomId={roomId}
                    roomPassword={roomPassword}
                    locale={locale}
                    onOpenSettingsAction={onOpenSettingsAction}
                />
            ) : playingNow ? (
                <PlayerEmbedSurfaceMemo
                    playingNowId={playingNow.id}
                    isPhotoPost={isTikTokPhotoPost({ video: playingNow })}
                    isLive={isVideoLive({ video: playingNow })}
                    effectiveLayoutMode={effectiveLayoutMode}
                    roomId={roomId}
                    roomIsPlaying={roomIsPlaying}
                    currentTime={isTikTokNow ? currentTime : 0}
                    volume={volume}
                    captionsEnabled={captionsEnabled}
                    youtubeEmbedMounted={youtubeEmbedMounted}
                    embedSeedVideoId={embedSeedVideoIdRef.current}
                    isTikTokNow={isTikTokNow}
                    onYoutubeReadyAction={onPlayerReady}
                    onYoutubeStateChangeAction={onPlayerStateChange}
                    onYoutubeErrorAction={onPlayerError}
                    onEndedAction={handleEmbedEnded}
                    onSkipUnplayableAction={handleSkipUnplayable}
                    setIsPlaying={setIsPlaying}
                    ensureConnectedAndSend={ensureConnectedAndSend}
                    embedVariant={
                        // TV/player layouts must keep the invite QR in the same
                        // document surface; YouTube native fullscreen cannot own
                        // the iframe or it will hide the QR overlay.
                        isTvViewport ? 'tv' : 'laptop'
                    }
                />
            ) : (
                <div className="absolute inset-0 bg-background" aria-hidden />
            )}

            {isTvPlayerIdle && !roomId && tvSuppressAutoCreate && (
                <div className="absolute inset-0 z-[5] flex items-center justify-center bg-background">
                    {!isTvViewport ? (
                        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgb(39_39_42_/_0.55),transparent_62%)]" />
                    ) : null}
                    <div
                        className={cn(
                            'pointer-events-auto relative z-[1] max-h-full overflow-y-auto py-safe-offset',
                            showRecoveryModeBar && 'pb-28',
                        )}
                    >
                        <TvRoomLobby
                            compact={isBothIdleLayout}
                            onOpenSettingsAction={onOpenSettingsAction}
                        />
                    </div>
                </div>
            )}

            {isTvIdle && roomId && (
                <TvPlayerQrZone
                    roomId={roomId}
                    roomPassword={roomPassword}
                    disableLayoutMorph={isTvViewport}
                    locale={locale}
                    showQR={showQRInPlayer}
                    isIdle
                    compact={isBothIdleLayout}
                    reserveFooterSpace={showRecoveryModeBar}
                    onOpenSettingsAction={onOpenSettingsAction}
                />
            )}

            {isTvPlayerIdle && (
                <div className="pointer-events-auto absolute right-safe-offset top-safe-offset z-[6] flex items-center gap-3 sm:gap-4">
                    {showCornerTvSwitch ? (
                        <TvIdleLayoutSwitch effectiveLayoutMode={effectiveLayoutMode} />
                    ) : null}
                    <LanguageSwitcher variant="overlay" />
                </div>
            )}

            {showRecoveryModeBar ? (
                <div
                    className={cn(
                        'pointer-events-auto absolute inset-x-0 bottom-0 z-[6] border-t border-zinc-800/80 px-4 py-3 pb-safe-offset',
                        isTvViewport ? 'bg-zinc-950' : 'bg-zinc-950/95 backdrop-blur-sm',
                    )}
                >
                    <p
                        className={cn(
                            'mb-2 text-center',
                            isTvViewport ? 'text-sm text-zinc-300' : 'text-xs text-zinc-500',
                        )}
                    >
                        {t('tvIdleModeHint')}
                    </p>
                    <LayoutModeSwitch
                        tone="overlay-visible"
                        className="w-full"
                        choices={RECOVERY_MODE_CHOICES}
                    />
                </div>
            ) : null}

            {playingNow && !isCarMode && shouldShowTimer && videoQueue.length > 0 && (
                <div
                    className={cn(
                        'absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center',
                        isTvViewport ? 'bg-black' : 'bg-black/85',
                    )}
                >
                    <h3 className="mb-4 text-xl font-semibold">{t('nextUp')}</h3>
                    <div className="flex w-full max-w-lg flex-col items-center gap-4 px-2">
                        <ControlsStageThumbnail
                            src={getVideoThumbnailUrl({ video: videoQueue[0], size: 'large' })}
                            videoId={videoQueue[0].id}
                            srcSet={getVideoThumbnailSrcSet({ video: videoQueue[0] })}
                            title={videoQueue[0].title}
                            flatOnTv={isTvViewport}
                        />
                        <div className="space-y-2">
                            <p
                                className={cn(
                                    'line-clamp-2 font-medium',
                                    isTvViewport && 'text-base text-white',
                                )}
                            >
                                {videoQueue[0].title}
                            </p>
                            <VideoChannels video={videoQueue[0]} tone="inverse" align="center" />
                            {videoQueue[0].singerName ? (
                                <p
                                    className={cn(
                                        'text-sm',
                                        isTvViewport ? 'text-zinc-200' : 'text-muted-foreground',
                                    )}
                                >
                                    {t('singer')}: {videoQueue[0].singerName}
                                </p>
                            ) : null}
                            <p
                                className={cn(
                                    'text-sm',
                                    isTvViewport ? 'text-zinc-200' : 'text-muted-foreground',
                                )}
                            >
                                {t('startingIn')}:{' '}
                                <CountdownTimer
                                    classNames="text-sm font-medium text-white"
                                    initialSeconds={NEXT_VIDEO_COUNTDOWN_SECONDS}
                                    onCountdownComplete={handleVideoFinished}
                                />
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <div className="pointer-events-auto absolute left-safe-offset top-safe-offset z-[100] flex flex-col items-start gap-2.5">
                {!isTvPlayerIdle &&
                    !isCarMode &&
                    roomId &&
                    effectiveLayoutMode !== 'remote' &&
                    showQRInPlayer && (
                        <TvPlayerQrZone
                            roomId={roomId}
                            roomPassword={roomPassword}
                            locale={locale}
                            showQR={showQRInPlayer}
                            isIdle={false}
                            disableLayoutMorph
                            // The room setting already controls whether this component mounts.
                            // Once enabled, keep the invite QR visible at every player size.
                            forceCornerVisible
                            onOpenSettingsAction={handleOpenSettings}
                        />
                    )}
            </div>

            {(showPlayerFullscreenButton || showPlayerSettingsButton) && (
                <div className="pointer-events-auto absolute right-[max(var(--safe-right),0.375rem)] top-safe-offset z-20 flex items-center gap-2">
                    {showPlayerFullscreenButton && (
                        <Button
                            type="button"
                            variant="secondary"
                            size={useCompactPlayerControls || hasFinePointer ? 'icon' : 'default'}
                            className="rounded-full border-0 bg-black/55 text-white shadow-md backdrop-blur-sm hover:bg-black/75"
                            onClick={handleToggleFullscreen}
                            aria-label={t(isFullscreen ? 'exitFullscreen' : 'fullscreen')}
                        >
                            {isFullscreen ? (
                                <Minimize2 className="h-5 w-5" />
                            ) : (
                                <Maximize2 className="h-5 w-5" />
                            )}
                            {!hasFinePointer && !useCompactPlayerControls ? (
                                <span>{t(isFullscreen ? 'exitFullscreen' : 'fullscreen')}</span>
                            ) : null}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="h-10 w-10 rounded-full border-0 bg-black/55 text-white shadow-md backdrop-blur-sm hover:bg-black/75"
                        onClick={handleOpenSettings}
                        onMouseEnter={onSettingsPrefetch}
                        onFocus={onSettingsPrefetch}
                        aria-label={t('settings')}
                    >
                        <Settings className="h-5 w-5" />
                    </Button>
                </div>
            )}
        </div>
    );

    if (isTvViewport) {
        return playerSurface;
    }

    return <LayoutGroup id="tv-player-qr">{playerSurface}</LayoutGroup>;
}

export const PlayerColumn = memo(PlayerColumnInner);
