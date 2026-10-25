import { describe, expect, it } from 'vitest';

import {
    IDENTITY_COOKIE_NAME,
    createIdentityToken,
    hashIdentityToken,
    parseIdentityCookie,
    serializeIdentityCookie,
} from '@/persistence/guest-identity';

describe('guest identity cookie', () => {
    it('creates a high-entropy token and stores only its hash', () => {
        const first = createIdentityToken();
        const second = createIdentityToken();

        expect(first).not.toBe(second);
        expect(first).toMatch(/^[A-Za-z0-9_-]{40,}$/);
        expect(hashIdentityToken(first)).not.toBe(first);
        expect(hashIdentityToken(first)).toBe(hashIdentityToken(first));
    });

    it('reads only a bounded identity cookie', () => {
        const token = createIdentityToken();
        expect(parseIdentityCookie(`${IDENTITY_COOKIE_NAME}=${token}`)).toBe(token);
        expect(parseIdentityCookie(`other=1; ${IDENTITY_COOKIE_NAME}=${token}; theme=dark`)).toBe(
            token,
        );
        expect(parseIdentityCookie(`${IDENTITY_COOKIE_NAME}=bad value`)).toBeNull();
        expect(parseIdentityCookie('')).toBeNull();
    });

    it('serializes an HTTP-only one-year cookie', () => {
        const cookie = serializeIdentityCookie('abc_DEF-123');
        expect(cookie).toContain(`${IDENTITY_COOKIE_NAME}=abc_DEF-123`);
        expect(cookie).toContain('Max-Age=31536000');
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('SameSite=Lax');
        expect(cookie).toContain('Path=/');
    });

    it('adds Secure only when the deployment is behind HTTPS', () => {
        expect(serializeIdentityCookie('abc_DEF-123', { secure: true })).toContain('Secure');
        expect(serializeIdentityCookie('abc_DEF-123', { secure: false })).not.toContain('Secure');
    });
});
