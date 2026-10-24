import { createI18nServer, setStaticParamsLocale } from 'next-international/server';
import th from './th';

export { setStaticParamsLocale };

export const { getI18n, getScopedI18n, getCurrentLocale, getStaticParams } = createI18nServer(
    {
        th: () => import('./th'),
        vi: () => import('./vi'),
        en: () => import('./en'),
    },
    {
        segmentName: 'locale',
        fallbackLocale: th,
    },
);
