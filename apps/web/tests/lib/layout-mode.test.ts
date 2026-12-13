import { describe, expect, it } from 'vitest';

import {
    getEffectiveLayoutMode,
    getSuggestedLayoutMode,
    shouldUseTvIdleShell,
    shouldShowModeRecoveryBar,
    TV_MIN_WIDTH_PX,
} from '@/lib/layout-mode';

describe('getSuggestedLayoutMode', () => {
    it('suggests player at TV breakpoint and remote below', () => {
        expect(getSuggestedLayoutMode(TV_MIN_WIDTH_PX)).toBe('player');
        expect(getSuggestedLayoutMode(TV_MIN_WIDTH_PX - 1)).toBe('remote');
        expect(getSuggestedLayoutMode(0)).toBe('remote');
    });
});

describe('getEffectiveLayoutMode', () => {
    it('respects user override regardless of viewport', () => {
        expect(
            getEffectiveLayoutMode({
                storedLayoutMode: 'remote',
                layoutModeSource: 'user',
                viewportWidth: 1920,
            }),
        ).toBe('remote');
    });

    it('uses viewport suggestion when source is auto', () => {
        expect(
            getEffectiveLayoutMode({
                storedLayoutMode: 'remote',
                layoutModeSource: 'auto',
                viewportWidth: 1280,
            }),
        ).toBe('player');
    });

    it('respects a session url override like user', () => {
        expect(
            getEffectiveLayoutMode({
                storedLayoutMode: 'player',
                layoutModeSource: 'url',
                viewportWidth: 390,
            }),
        ).toBe('player');
    });

    it('falls back to the mobile remote when both mode was saved on a narrow viewport', () => {
        expect(
            getEffectiveLayoutMode({
                storedLayoutMode: 'both',
                layoutModeSource: 'user',
                viewportWidth: 390,
            }),
        ).toBe('remote');
    });

    it('falls back to stored mode when viewport width is zero', () => {
        expect(
            getEffectiveLayoutMode({
                storedLayoutMode: 'player',
                layoutModeSource: 'auto',
                viewportWidth: 0,
            }),
        ).toBe('player');
    });
});

describe('shouldShowModeRecoveryBar', () => {
    it('does not show the recovery bar on a wide TV viewport', () => {
        expect(
            shouldShowModeRecoveryBar({
                effectiveLayoutMode: 'player',
                isNarrowViewport: false,
                isFullscreen: false,
                hasPlayerContent: true,
            }),
        ).toBe(false);
    });

    it('keeps recovery available for a narrow player layout on a non-TV viewport', () => {
        expect(
            shouldShowModeRecoveryBar({
                effectiveLayoutMode: 'player',
                isNarrowViewport: true,
                isFullscreen: false,
                hasPlayerContent: true,
            }),
        ).toBe(true);
    });
});

describe('shouldUseTvIdleShell', () => {
    it('keeps car mode in the full-height TV shell even while a song is playing', () => {
        expect(
            shouldUseTvIdleShell({
                isTvViewport: true,
                showsPlayer: true,
                hasPlayingVideo: true,
                carMode: true,
            }),
        ).toBe(true);
    });
});
