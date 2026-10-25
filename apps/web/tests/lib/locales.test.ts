import { describe, expect, it } from 'vitest';

import en from '@/locales/en';
import th from '@/locales/th';

function placeholders(value: string): string[] {
    return [...value.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]!).sort();
}

describe('locale dictionaries', () => {
    it('keeps the same keys across English and Thai', () => {
        expect(Object.keys(th).sort()).toEqual(Object.keys(en).sort());
    });

    it('keeps interpolation placeholders identical in every locale', () => {
        for (const key of Object.keys(en) as Array<keyof typeof en>) {
            expect(placeholders(th[key])).toEqual(placeholders(en[key]));
        }
    });

    it('provides Thai labels for the main user-facing controls', () => {
        expect(th['appearance.languageThai']).toBe('ภาษาไทย');
        expect(en['appearance.languageThai']).toBe('Thai');
        expect(th['youtubePage.search']).toBe('ค้นหา');
        expect(th['youtubePage.singer']).toBe('ผู้ร้อง');
        expect(th['roomSettings.createRoom']).toBe('สร้างห้อง');
        expect(th['videoQueue.noVideos']).toBe('คิวว่าง');
        expect(th['videoQueue.queueMode']).toBe('โหมดคิว');
        expect(th['tvPage.singer']).toBe('ผู้ร้อง');
    });
});
