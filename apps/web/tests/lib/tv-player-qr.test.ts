import { describe, expect, it } from 'vitest';

import { getTvPlayerQrVisibilityClass } from '@/lib/tv-player-qr';

describe('getTvPlayerQrVisibilityClass', () => {
    it('keeps the QR visible when the player layout was explicitly selected on a narrow viewport', () => {
        expect(getTvPlayerQrVisibilityClass(true)).toBe('block');
    });

    it('keeps the responsive desktop fallback for non-TV layouts', () => {
        expect(getTvPlayerQrVisibilityClass(false)).toBe('hidden lg:block');
    });
});
