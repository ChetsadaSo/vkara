'use client';

import { createI18nClient } from 'next-international/client';
import th from './th';

export const { useI18n, useScopedI18n, I18nProviderClient, useCurrentLocale } = createI18nClient(
    {
        th: () => import('./th'),
        vi: () => import('./vi'),
        en: () => import('./en'),
    },
    {
        fallbackLocale: th,
        segmentName: 'locale',
    },
);

export type SUPPORTED_LOCALES = 'th' | 'vi' | 'en';
