import * as React from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

Object.assign(globalThis, { React });

const mocks = vi.hoisted(() => ({
    setCurrentTab: vi.fn(),
}));

vi.mock('lucide-react', () => ({
    Search: 'svg',
    SlidersVertical: 'svg',
}));

vi.mock('@/locales/client', () => ({
    useScopedI18n: () => (key: string) =>
        ({
            controlsEmptyTitle: 'ยังไม่มีเพลงที่เล่น',
            controlsEmptyDescription: 'ค้นหาวิดีโอหรือเลือกจากคิวเพื่อเริ่มเล่นบนทีวี',
            openSearch: 'ค้นหาวิดีโอ',
            openQueue: 'เปิดคิว',
        })[key] ?? key,
}));

vi.mock('@/store/youtubeStore', () => ({
    useYouTubeStore: () => ({
        room: undefined,
        currentTab: 'controls',
        setCurrentTab: mocks.setCurrentTab,
    }),
}));

vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('@/components/pages/youtube/ControlsAmbientBackdrop', () => ({
    ControlsAmbientBackdrop: 'div',
}));
vi.mock('@/components/pages/youtube/ControlsNowPlayingMeta', () => ({
    ControlsNowPlayingMeta: 'div',
}));
vi.mock('@/components/pages/youtube/ControlsThumbDeck', () => ({
    ControlsThumbDeck: 'div',
}));
vi.mock('@/components/pages/youtube/remote-chrome', () => ({
    useNowPlayingLayoutPhase: () => 'open',
}));

import { PlayerControlsTabs } from '@/components/pages/youtube/PlayerControlsTabs';

function collectText(node: ReactNode): string {
    if (typeof node === 'string' || typeof node === 'number') {
        return String(node);
    }

    if (Array.isArray(node)) {
        return node.map(collectText).join('');
    }

    if (node && typeof node === 'object' && 'props' in node) {
        return collectText(
            (node as ReactElement<{ children?: ReactNode }>).props.children,
        );
    }

    return '';
}

describe('PlayerControlsTabs empty state', () => {
    it('offers search without a duplicate queue shortcut', () => {
        const rendered = PlayerControlsTabs();
        const text = collectText(rendered);

        expect(text).toContain('ค้นหาวิดีโอ');
        expect(text).not.toContain('เปิดคิว');
    });
});
