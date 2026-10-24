import type { Metadata } from 'next';

import { env } from '@/env';
import { CREATOR_GITHUB_URL, CREATOR_LEGAL_NAME } from '@/lib/creator';
import {
    APP_LOCALES,
    DEFAULT_APP_LOCALE,
    getLocalePublicPath,
    type AppLocale,
} from '@/lib/locale-path';
import { getSiteUrl } from '@/lib/site-url';

export type SeoTranslations = {
    title: string;
    description: string;
    keywords: string;
    siteName: string;
    ogImageAlt: string;
};

const OPEN_GRAPH_LOCALE: Record<AppLocale, string> = {
    th: 'th_TH',
    vi: 'vi_VN',
    en: 'en_US',
};

function buildLanguageAlternates(): Record<string, string> {
    const languages: Record<string, string> = {
        'x-default': getLocalePublicPath(DEFAULT_APP_LOCALE),
    };

    for (const locale of APP_LOCALES) {
        languages[locale] = getLocalePublicPath(locale);
    }

    return languages;
}

export function buildPageMetadata(locale: AppLocale, t: SeoTranslations): Metadata {
    const canonicalPath = getLocalePublicPath(locale);
    const keywords = t.keywords
        .split(',')
        .map((keyword) => keyword.trim())
        .filter(Boolean);
    const alternateLocale = APP_LOCALES
        .filter((appLocale) => appLocale !== locale)
        .map((appLocale) => OPEN_GRAPH_LOCALE[appLocale]);

    return {
        metadataBase: getSiteUrl(),
        title: {
            default: t.title,
            template: `%s | ${t.siteName}`,
        },
        description: t.description,
        keywords,
        applicationName: t.siteName,
        authors: [{ name: CREATOR_LEGAL_NAME, url: CREATOR_GITHUB_URL }],
        creator: CREATOR_LEGAL_NAME,
        icons: {
            icon: [
                { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
                { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            ],
            apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
        },
        formatDetection: {
            telephone: false,
        },
        alternates: {
            canonical: canonicalPath,
            languages: buildLanguageAlternates(),
        },
        openGraph: {
            type: 'website',
            locale: OPEN_GRAPH_LOCALE[locale],
            alternateLocale,
            url: canonicalPath,
            title: t.title,
            description: t.description,
            siteName: t.siteName,
            images: [
                {
                    url: '/og-image.png',
                    width: 1200,
                    height: 630,
                    alt: t.ogImageAlt,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            title: t.title,
            description: t.description,
            images: ['/og-image.png'],
        },
        robots: {
            index: true,
            follow: true,
            googleBot: {
                index: true,
                follow: true,
                'max-video-preview': -1,
                'max-image-preview': 'large',
                'max-snippet': -1,
            },
        },
        ...(env.GOOGLE_SITE_VERIFICATION
            ? { verification: { google: env.GOOGLE_SITE_VERIFICATION } }
            : {}),
    };
}
