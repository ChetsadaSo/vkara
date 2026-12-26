/**
 * TV mode is an explicit user choice, so its corner QR must not depend on the
 * desktop `lg` breakpoint. A narrow CSS viewport can still be a real TV
 * surface (browser zoom, device scale, split window, or embedded browser).
 */
export function getTvPlayerQrVisibilityClass(forceCornerVisible: boolean): string {
    return forceCornerVisible ? 'block' : 'hidden lg:block';
}

/**
 * Fullscreen is an explicit request to keep the player surface visible. The
 * responsive fallback must not hide its room QR on a narrow viewport.
 */
export function shouldForceTvPlayerQrVisible({
    isTvViewport,
    isFullscreen,
}: {
    isTvViewport: boolean;
    isFullscreen: boolean;
}): boolean {
    return isTvViewport || isFullscreen;
}

const TV_CAR_MODE_QR_MIN_SIZE = 160;
const TV_CAR_MODE_QR_MAX_SIZE = 220;
const TV_CAR_MODE_QR_DEFAULT_SIZE = 180;

/**
 * Keep the car-mode room QR scan-friendly without letting it consume the
 * entire viewport. The height limit matters on landscape car displays where
 * the title and room code share the same short screen.
 */
export function getTvCarModeQrSize({
    width,
    height,
}: {
    width: number;
    height: number;
}): number {
    if (width <= 0 || height <= 0) {
        return TV_CAR_MODE_QR_DEFAULT_SIZE;
    }

    return Math.max(
        TV_CAR_MODE_QR_MIN_SIZE,
        Math.min(
            TV_CAR_MODE_QR_MAX_SIZE,
            Math.floor(width * 0.46),
            Math.floor(height * 0.33),
        ),
    );
}

export function shouldShowTvIdleQr({
    isTvPlayerIdle,
    roomId,
    isCarMode,
}: {
    isTvPlayerIdle: boolean;
    roomId: string | null | undefined;
    isCarMode: boolean;
}): boolean {
    return isTvPlayerIdle && Boolean(roomId) && !isCarMode;
}
