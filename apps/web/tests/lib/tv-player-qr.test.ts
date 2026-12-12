import { describe, expect, it } from 'vitest';

import {
    getTvPlayerQrVisibilityClass,
    getTvCarModeQrSize,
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

describe('getTvCarModeQrSize', () => {
    it('shrinks the QR for a narrow phone viewport', () => {
        expect(getTvCarModeQrSize({ width: 390, height: 844 })).toBe(179);
    });

    it('uses a scan-friendly minimum on a short landscape car display', () => {
        expect(getTvCarModeQrSize({ width: 800, height: 450 })).toBe(160);
    });

    it('caps the QR size on a large TV viewport', () => {
        expect(getTvCarModeQrSize({ width: 1920, height: 1080 })).toBe(220);
    });
});
