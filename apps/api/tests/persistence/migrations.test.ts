import { describe, expect, it } from 'vitest';

import {
    type MigrationDatabase,
    USER_DATA_MIGRATIONS,
    applyUserDataMigrations,
} from '@/persistence/migrations';

describe('user-data migrations', () => {
    it('defines the first schema with guest data and playlist tables', () => {
        expect(USER_DATA_MIGRATIONS).toHaveLength(1);
        const migration = USER_DATA_MIGRATIONS[0];
        expect(migration?.version).toBe(1);
        expect(migration?.sql).toContain('guest_identities');
        expect(migration?.sql).toContain('media_metadata');
        expect(migration?.sql).toContain('favorites');
        expect(migration?.sql).toContain('play_history');
        expect(migration?.sql).toContain('search_history');
        expect(migration?.sql).toContain('playlists');
        expect(migration?.sql).toContain('playlist_items');
        expect(migration?.sql).toContain('playlist_share_links');
        expect(migration?.sql).toContain('token_hash TEXT PRIMARY KEY');
    });

    it('applies only missing migrations under a transaction', async () => {
        const queries: string[] = [];
        const db: MigrationDatabase = {
            async unsafe<T = unknown>(query: string): Promise<T[]> {
                queries.push(query);
                if (query.includes('SELECT version FROM schema_migrations')) {
                    return [{ version: 1 }] as T[];
                }
                return [];
            },
            async begin<T>(callback: (transaction: MigrationDatabase) => Promise<T>): Promise<T> {
                queries.push('BEGIN');
                const result = await callback(db);
                queries.push('COMMIT');
                return result;
            },
        };

        await applyUserDataMigrations(db);

        expect(queries[0]).toBe('BEGIN');
        expect(queries).toContain('SELECT pg_advisory_xact_lock(74199501)');
        expect(queries).toContain('SELECT version FROM schema_migrations ORDER BY version');
        expect(queries.at(-1)).toBe('COMMIT');
        expect(queries.some((query) => query.includes('INSERT INTO schema_migrations'))).toBe(false);
    });
});
