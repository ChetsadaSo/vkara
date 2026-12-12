/**
 * TV mode is an explicit user choice, so its corner QR must not depend on the
 * desktop `lg` breakpoint. A narrow CSS viewport can still be a real TV
 * surface (browser zoom, device scale, split window, or embedded browser).
 */
export function getTvPlayerQrVisibilityClass(forceCornerVisible: boolean): string {
    return forceCornerVisible ? 'block' : 'hidden lg:block';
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
