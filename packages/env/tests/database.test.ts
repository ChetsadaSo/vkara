import { describe, expect, it } from 'vitest';

import { isPersistentUserDataEnabled } from '../src/database';

describe('isPersistentUserDataEnabled', () => {
    it('stays disabled by default', () => {
        expect(isPersistentUserDataEnabled({})).toBe(false);
        expect(
            isPersistentUserDataEnabled({ DATABASE_URL: 'postgres://localhost/vkara' }),
        ).toBe(false);
    });

    it('requires both the flag and a database URL', () => {
        expect(isPersistentUserDataEnabled({ VKARA_PERSISTENT_USER_DATA: '1' })).toBe(false);
        expect(
            isPersistentUserDataEnabled({
                VKARA_PERSISTENT_USER_DATA: '1',
                DATABASE_URL: 'postgres://localhost/vkara',
            }),
        ).toBe(true);
    });

    it('accepts the shared boolean formats and rejects explicit false', () => {
        for (const value of ['true', 'TRUE', 'yes', 'on']) {
            expect(
                isPersistentUserDataEnabled({
                    VKARA_PERSISTENT_USER_DATA: value,
                    DATABASE_URL: 'postgres://localhost/vkara',
                }),
            ).toBe(true);
        }

        expect(
            isPersistentUserDataEnabled({
                VKARA_PERSISTENT_USER_DATA: 'false',
                DATABASE_URL: 'postgres://localhost/vkara',
            }),
        ).toBe(false);
    });
});
