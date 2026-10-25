import { describe, expect, it } from 'vitest';

import en from '@/locales/en';
import th from '@/locales/th';
import { buildStructuredData } from '@/lib/seo/structured-data';

describe('creator credit copy', () => {
    it('uses the creator credit in English and Thai', () => {
        expect(en['credit.bylinePrefix']).toBe('Made by');
        expect(th['credit.bylinePrefix']).toBe('สร้างโดย');
    });

    it('keeps the creator tagline available in both locales', () => {
        expect(en['credit.tagline']).toBeTruthy();
        expect(th['credit.tagline']).toBeTruthy();
    });
});

describe('buildStructuredData', () => {
    it('names Lê Huy Giang as the application creator', () => {
        const schemas = buildStructuredData({
            locale: 'en',
            title: 'vkara',
            description: 'karaoke',
            siteName: 'vkara',
        });

        expect(schemas).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    '@type': 'WebApplication',
                    creator: {
                        '@type': 'Person',
                        name: 'Lê Huy Giang',
                        alternateName: '@lehuygiang28',
                        url: 'https://github.com/lehuygiang28',
                    },
                }),
            ]),
        );
    });
});
