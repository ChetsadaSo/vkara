import { describe, expect, it } from 'vitest';

import { buildPageMetadata } from '@/lib/seo/metadata';
import { buildStructuredData } from '@/lib/seo/structured-data';

const translations = {
    title: 'vkara - ร้องคาราโอเกะออนไลน์ด้วยกัน',
    description: 'แอปคาราโอเกะออนไลน์',
    keywords: 'คาราโอเกะ,เพลง',
    siteName: 'vkara',
    ogImageAlt: 'ห้องคาราโอเกะ',
};

describe('Thai SEO locale metadata', () => {
    it('publishes Thai Open Graph and alternate URL metadata', () => {
        const metadata = buildPageMetadata('th', translations);

        expect(metadata.alternates?.canonical).toBe('/');
        expect(metadata.alternates?.languages).toEqual({
            'x-default': '/',
            th: '/',
            en: '/en',
        });
        expect(metadata.openGraph).toMatchObject({
            locale: 'th_TH',
            alternateLocale: ['en_US'],
            images: [{ url: '/og-image-th.png' }],
        });
        expect(metadata.twitter).toMatchObject({ images: ['/og-image-th.png'] });
    });

    it('publishes Thai language codes in structured data', () => {
        const [webApplication, webSite] = buildStructuredData({
            locale: 'th',
            ...translations,
        });

        expect(webApplication.inLanguage).toBe('th-TH');
        expect(webSite.inLanguage).toEqual(['th-TH', 'en-US']);
    });
});
