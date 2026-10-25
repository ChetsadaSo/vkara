import { describe, expect, it } from 'vitest';

import { filterCatalogsByLocale, getCuratedCatalogsForLocale, loadCatalogs } from '@src/index';
import type { CuratedPlaylistsFile } from '@src/schema';

const sampleFile: CuratedPlaylistsFile = {
    version: 1,
    catalogs: [
        {
            id: 'karaoke',
            suggestLocales: ['th', 'en'],
            playlists: [
                'https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
                'https://www.youtube.com/playlist?list=PLRH1bes7ddmVMYRkmPNJY4lFZsGlAAXbC',
            ],
        },
        {
            id: 'music',
            suggestLocales: ['en'],
            playlists: [],
        },
        {
            id: 'vi-only',
            suggestLocales: ['th'],
            playlists: ['https://www.youtube.com/playlist?list=PLRH1bes7ddmVp0Cpe2OWJxK6zqA2h8CrD'],
        },
    ],
};

const duplicateIdFile: CuratedPlaylistsFile = {
    version: 1,
    catalogs: [
        {
            id: 'karaoke',
            suggestLocales: ['th', 'en'],
            playlists: ['https://www.youtube.com/playlist?list=PLVIET1111111111111111111111111111'],
        },
        {
            id: 'music',
            suggestLocales: ['th', 'en'],
            playlists: ['https://www.youtube.com/playlist?list=PLMUSIC111111111111111111111111111'],
        },
        {
            id: 'karaoke',
            suggestLocales: ['en', 'th'],
            playlists: ['https://www.youtube.com/playlist?list=PLENGLISH222222222222222222222222'],
        },
    ],
};

const retiredVietnamesePlaylistIds = [
    'PLRH1bes7ddmWZCJsf02s3WLhtMV2dXbWO',
    'PLRH1bes7ddmVMYRkmPNJY4lFZsGlAAXbC',
    'PLRH1bes7ddmVp0Cpe2OWJxK6zqA2h8CrD',
    'PLRH1bes7ddmWyHL0CVqETM7p3mVwdFXFx',
    'PLRH1bes7ddmWO-sNw14I-FxKKvxMujKoc',
];

describe('loadCatalogs', () => {
    it('does not ship retired Vietnamese starter playlists', () => {
        const playlistUrls = loadCatalogs().flatMap((catalog) => catalog.playlists);

        for (const playlistId of retiredVietnamesePlaylistIds) {
            expect(playlistUrls.some((url) => url.includes(playlistId))).toBe(false);
        }
    });

    it('loads shipped curated starters from playlists.json', () => {
        const catalogs = loadCatalogs();
        const karaoke = catalogs.find((catalog) => catalog.id === 'karaoke');
        const music = catalogs.find((catalog) => catalog.id === 'music');
        expect(karaoke).toBeUndefined();
        expect(music?.playlists).toHaveLength(2);
        expect(music?.playlists[0]).toContain('PL4QNnZJr8sRPBDlr3IIOlQjn0s99efDYG');
        expect(music?.playlists[1]).toContain('PLfvoLC68l41l3xONL6zGJhrQC423tEYlJ');
    });

    it('rejects invalid playlist URLs', () => {
        expect(() =>
            loadCatalogs({
                version: 1,
                catalogs: [
                    {
                        id: 'bad',
                        suggestLocales: ['en'],
                        playlists: ['not-a-playlist'],
                    },
                ],
            }),
        ).toThrow();
    });
});

describe('filterCatalogsByLocale', () => {
    it('filters by locale, omits empty catalogs, and keeps playlist order', () => {
        const th = filterCatalogsByLocale(loadCatalogs(sampleFile), 'th');
        expect(th.map((catalog) => catalog.id)).toEqual(['karaoke', 'vi-only']);
        expect(th[0]?.playlists[0]).toContain('PLFgquLnL59');

        const en = filterCatalogsByLocale(loadCatalogs(sampleFile), 'en');
        expect(en.map((catalog) => catalog.id)).toEqual(['karaoke']);
        expect(en.some((catalog) => catalog.id === 'music')).toBe(false);
        expect(en.some((catalog) => catalog.id === 'vi-only')).toBe(false);
    });

    it('merges duplicate ids with locale-priority playlist order', () => {
        const th = filterCatalogsByLocale(loadCatalogs(duplicateIdFile), 'th');
        expect(th.map((catalog) => catalog.id)).toEqual(['karaoke', 'music']);
        expect(th[0]?.playlists).toEqual([
            expect.stringContaining('PLVIET111'),
            expect.stringContaining('PLENGLISH222'),
        ]);

        const en = filterCatalogsByLocale(loadCatalogs(duplicateIdFile), 'en');
        expect(en[0]?.playlists).toEqual([
            expect.stringContaining('PLENGLISH222'),
            expect.stringContaining('PLVIET111'),
        ]);
    });

    it('ships one vocal-first music catalog for each UI locale', () => {
        for (const locale of ['th', 'en'] as const) {
            const catalogs = filterCatalogsByLocale(loadCatalogs(), locale);
            expect(catalogs.map((catalog) => catalog.id)).toEqual(['music']);
            expect(catalogs[0]?.playlists).toHaveLength(2);
        }

        const enKaraoke = getCuratedCatalogsForLocale('en').find(
            (catalog) => catalog.id === 'karaoke',
        );
        expect(enKaraoke).toBeUndefined();
    });
});
