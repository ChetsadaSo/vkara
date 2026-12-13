import type { LayoutModeSource, YouTubeStoreLayoutMode } from '@/store/youtubeStore';

/** Large screens → TV (player); phones → Mobile remote. */
export const TV_MIN_WIDTH_PX = 1024;

export function shouldShowModeRecoveryBar({
    effectiveLayoutMode,
    isNarrowViewport,
    isFullscreen,
    hasPlayerContent,
}: {
    effectiveLayoutMode: YouTubeStoreLayoutMode;
    isNarrowViewport: boolean;
    isFullscreen: boolean;
    hasPlayerContent: boolean;
}): boolean {
    return (
        effectiveLayoutMode === 'player' && isNarrowViewport && !isFullscreen && hasPlayerContent
    );
}

export function shouldUseTvIdleShell({
    isTvViewport,
    showsPlayer,
    hasPlayingVideo,
    carMode,
}: {
    isTvViewport: boolean;
    showsPlayer: boolean;
    hasPlayingVideo: boolean;
    carMode: boolean;
}): boolean {
    return isTvViewport && showsPlayer && (!hasPlayingVideo || carMode);
}

export function getSuggestedLayoutMode(width: number): YouTubeStoreLayoutMode {
    if (width >= TV_MIN_WIDTH_PX) {
        return 'player';
    }
    return 'remote';
}

export function getEffectiveLayoutMode({
    storedLayoutMode,
    layoutModeSource,
    viewportWidth,
}: {
    storedLayoutMode: YouTubeStoreLayoutMode;
    layoutModeSource: LayoutModeSource;
    viewportWidth: number;
}): YouTubeStoreLayoutMode {
    // The side-by-side "both" layout has no usable geometry on a phone: it
    // stacks the player above the remote and makes the TV QR screen collide
    // with the mobile controls. Keep explicit player overrides intact, but
    // always make the combined layout safe on narrow viewports.
    if (storedLayoutMode === 'both' && viewportWidth > 0 && viewportWidth < TV_MIN_WIDTH_PX) {
        return 'remote';
    }

    if (layoutModeSource === 'user' || layoutModeSource === 'url') {
        return storedLayoutMode;
    }

    if (viewportWidth > 0) {
        return getSuggestedLayoutMode(viewportWidth);
    }

    return storedLayoutMode;
}
