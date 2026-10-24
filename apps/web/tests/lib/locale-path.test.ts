import { describe, expect, it } from 'vitest';

import {
    APP_LOCALES,
    buildLocalePrefixedPath,
    buildLocaleSharePath,
    DEFAULT_APP_LOCALE,
    getLocalePublicPath,
    isAppLocale,
    stripLocaleFromPath,
} from '@/lib/locale-path';

describe('isAppLocale', () => {
    it('accepts supported locales only', () => {
        for (const locale of APP_LOCALES) {
            expect(isAppLocale(locale)).toBe(true);
        }
        expect(isAppLocale('fr')).toBe(false);
        expect(isAppLocale('')).toBe(false);
    });
});

describe('getLocalePublicPath', () => {
    it('omits prefix for default locale', () => {
        expect(getLocalePublicPath(DEFAULT_APP_LOCALE)).toBe('/');
        expect(getLocalePublicPath('th')).toBe('/');
        expect(getLocalePublicPath('vi')).toBe('/vi');
        expect(getLocalePublicPath('en')).toBe('/en');
    });
});

describe('stripLocaleFromPath', () => {
    it('strips single locale prefix', () => {
        expect(stripLocaleFromPath('/en/search')).toEqual({
            locale: 'en',
            cleanPath: '/search',
        });
        expect(stripLocaleFromPath('/th/search')).toEqual({
            locale: 'th',
            cleanPath: '/search',
        });
        expect(stripLocaleFromPath('/vi')).toEqual({ locale: 'vi', cleanPath: '/' });
    });

    it('leaves non-locale paths untouched', () => {
        expect(stripLocaleFromPath('/search')).toEqual({
            locale: null,
            cleanPath: '/search',
        });
    });

    it('parses concatenated locale blobs like /vien', () => {
        expect(stripLocaleFromPath('/vien/room')).toEqual({
            locale: 'en',
            cleanPath: '/room',
        });
    });
});

describe('buildLocalePrefixedPath', () => {
    it('maps vi paths with its explicit prefix', () => {
        expect(buildLocalePrefixedPath('/en/foo', 'vi')).toBe('/vi/foo');
    });

    it('maps Thai paths without prefix', () => {
        expect(buildLocalePrefixedPath('/en/foo', 'th')).toBe('/foo');
        expect(buildLocalePrefixedPath('/', 'th')).toBe('/');
    });

    it('preserves the room path while switching locale', () => {
        expect(buildLocalePrefixedPath('/th', 'vi')).toBe('/vi');
        expect(buildLocalePrefixedPath('/vi', 'th')).toBe('/');
    });

    it('prefixes en paths', () => {
        expect(buildLocalePrefixedPath('/foo', 'en')).toBe('/en/foo');
        expect(buildLocalePrefixedPath('/', 'en')).toBe('/en');
    });
});

describe('buildLocaleSharePath', () => {
    it('matches public locale root', () => {
        expect(buildLocaleSharePath('th')).toBe('/');
        expect(buildLocaleSharePath('vi')).toBe('/vi');
        expect(buildLocaleSharePath('en')).toBe('/en');
    });
});
