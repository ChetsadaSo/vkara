import { buildCreatorPerson } from '@/lib/creator';
import { APP_LOCALES, getLocalePublicPath, type AppLocale } from '@/lib/locale-path';
import { getSiteUrl } from '@/lib/site-url';

type StructuredDataInput = {
    locale: AppLocale;
    title: string;
    description: string;
    siteName: string;
};

const SCHEMA_LOCALE: Record<AppLocale, string> = {
    th: 'th-TH',
    en: 'en-US',
};

export function buildStructuredData({ locale, title, description, siteName }: StructuredDataInput) {
    const siteUrl = getSiteUrl().origin;
    const pageUrl = `${siteUrl}${getLocalePublicPath(locale)}`;

    const webApplication = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: siteName,
        headline: title,
        description,
        url: pageUrl,
        inLanguage: SCHEMA_LOCALE[locale],
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requires JavaScript. Requires HTML5.',
        offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
        },
        image: `${siteUrl}/${locale === 'en' ? 'og-image-en.svg' : 'og-image.svg'}`,
        creator: buildCreatorPerson(),
    };

    const webSite = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteName,
        description,
        url: siteUrl,
        inLanguage: APP_LOCALES.map((appLocale) => SCHEMA_LOCALE[appLocale]),
        potentialAction: {
            '@type': 'SearchAction',
            target: {
                '@type': 'EntryPoint',
                urlTemplate: `${pageUrl}?q={search_term_string}`,
            },
            'query-input': 'required name=search_term_string',
        },
    };

    return [webApplication, webSite];
}
