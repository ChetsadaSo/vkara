import { describe, expect, it } from 'vitest';

import { hashShareToken } from '@/persistence/user-data-repository';

describe('playlist share tokens', () => {
    it('stores a one-way hash rather than the bearer token', () => {
        const token = 'abcdefghijklmnopqrstuvwxyz1234567890';
        const hashed = hashShareToken(token);

        expect(hashed).not.toBe(token);
        expect(hashed).toMatch(/^[a-f0-9]{64}$/u);
        expect(hashShareToken(token)).toBe(hashed);
    });
});
