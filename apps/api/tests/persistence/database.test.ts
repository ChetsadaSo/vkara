import { describe, expect, it, vi } from 'vitest';

import { getUserDataDatabaseHealth } from '@/persistence/database';

describe('user-data database health', () => {
    it('reports disabled when no database is configured', async () => {
        await expect(getUserDataDatabaseHealth(null)).resolves.toBe('disabled');
    });

    it('reports up after a successful database ping', async () => {
        const database = { unsafe: vi.fn().mockResolvedValue([{ ok: 1 }]) };

        await expect(getUserDataDatabaseHealth(database)).resolves.toBe('up');
        expect(database.unsafe).toHaveBeenCalledWith('SELECT 1');
    });

    it('reports down when the database ping fails', async () => {
        const database = { unsafe: vi.fn().mockRejectedValue(new Error('connection refused')) };

        await expect(getUserDataDatabaseHealth(database)).resolves.toBe('down');
    });
});
