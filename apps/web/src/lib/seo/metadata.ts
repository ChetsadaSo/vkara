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
    const ogImage = locale === 'en' ? '/og-image-en.png' : '/og-image-th.png';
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
            icon: [{ url: '/icons/surerod-logo.svg', sizes: 'any', type: 'image/svg+xml' }],
            apple: [{ url: '/icons/surerod-logo.svg', sizes: 'any', type: 'image/svg+xml' }],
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
                    url: ogImage,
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
            images: [ogImage],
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
