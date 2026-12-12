import { describe, expect, it } from 'vitest';

import {
    getTvPlayerQrVisibilityClass,
    shouldShowTvIdleQr,
} from '@/lib/tv-player-qr';

describe('getTvPlayerQrVisibilityClass', () => {
    it('keeps the QR visible when the player layout was explicitly selected on a narrow viewport', () => {
        expect(getTvPlayerQrVisibilityClass(true)).toBe('block');
    });

    it('keeps the responsive desktop fallback for non-TV layouts', () => {
        expect(getTvPlayerQrVisibilityClass(false)).toBe('hidden lg:block');
    });

    it('does not render the normal idle QR on top of the car-mode screen', () => {
        expect(
            shouldShowTvIdleQr({ isTvPlayerIdle: true, roomId: '1304', isCarMode: true }),
        ).toBe(false);
    });

    it('keeps the idle QR for a normal TV room', () => {
        expect(
            shouldShowTvIdleQr({ isTvPlayerIdle: true, roomId: '1304', isCarMode: false }),
        ).toBe(true);
    });
});
