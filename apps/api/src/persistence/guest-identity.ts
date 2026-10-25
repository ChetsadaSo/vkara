import { createHash, randomBytes } from 'node:crypto';

export const IDENTITY_COOKIE_NAME = 'vkara_identity';
const IDENTITY_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const IDENTITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,128}$/u;

export function createIdentityToken(): string {
    return randomBytes(32).toString('base64url');
}

export function hashIdentityToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function parseIdentityCookie(cookieHeader: string | null | undefined): string | null {
    if (!cookieHeader) {
        return null;
    }

    for (const part of cookieHeader.split(';')) {
        const separator = part.indexOf('=');
        if (separator < 0) {
            continue;
        }
        const name = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();
        if (name === IDENTITY_COOKIE_NAME && IDENTITY_TOKEN_PATTERN.test(value)) {
            return value;
        }
    }

    return null;
}

export function serializeIdentityCookie(token: string, options: { secure?: boolean } = {}): string {
    return [
        `${IDENTITY_COOKIE_NAME}=${token}`,
        `Max-Age=${IDENTITY_COOKIE_MAX_AGE}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        ...(options.secure ? ['Secure'] : []),
    ].join('; ');
}
