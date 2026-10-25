import { createI18nMiddleware } from 'next-international/middleware';
import { NextRequest, NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';

import {
    APP_LOCALES,
    DEFAULT_APP_LOCALE,
    isAppLocale,
    LOCALE_COOKIE_NAME,
    getLegacyVietnameseRedirectPath,
} from '@/lib/locale-path';

const I18nMiddleware = createI18nMiddleware({
    defaultLocale: DEFAULT_APP_LOCALE,
    locales: [...APP_LOCALES],
    urlMappingStrategy: 'rewrite',
    resolveLocaleFromRequest: () => DEFAULT_APP_LOCALE,
});

/**
 * Default locale (th) is served at `/` with no prefix.
 * English remains available at `/en`; retired Vietnamese paths redirect to Thai.
 */
function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    const legacyThaiPath = getLegacyVietnameseRedirectPath(pathname);
    if (legacyThaiPath) {
        const url = request.nextUrl.clone();
        url.pathname = legacyThaiPath;
        return NextResponse.redirect(url, 308);
    }

    // Default locale Smart TV display at `/tv` without locale prefix.
    if (pathname === '/tv' || pathname.startsWith('/tv/')) {
        const url = request.nextUrl.clone();
        url.pathname = `/${DEFAULT_APP_LOCALE}${pathname}`;
        const response = NextResponse.rewrite(url);
        response.cookies.set(LOCALE_COOKIE_NAME, DEFAULT_APP_LOCALE, {
            sameSite: 'strict',
            path: '/',
        });
        return response;
    }

    const localeSegment = pathname.split('/').filter(Boolean)[0];
    if (localeSegment && isAppLocale(localeSegment)) {
        const response = NextResponse.next();
        response.cookies.set(LOCALE_COOKIE_NAME, localeSegment, {
            sameSite: 'strict',
            path: '/',
        });
        return response;
    }

    const response = I18nMiddleware(request);

    if (pathname === '/') {
        response.cookies.set(LOCALE_COOKIE_NAME, DEFAULT_APP_LOCALE, {
            sameSite: 'strict',
            path: '/',
        });
    }

    return response;
}

export default Sentry.wrapMiddlewareWithSentry(middleware);

export const config = {
    matcher: ['/((?!api|static|monitoring|.*\\..*|_next|favicon.ico|robots.txt|llms.txt|icons).*)'],
};
