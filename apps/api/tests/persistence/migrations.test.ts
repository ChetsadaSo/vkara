import { describe, expect, it } from 'vitest';

import {
    type MigrationDatabase,
    USER_DATA_MIGRATIONS,
    applyUserDataMigrations,
} from '@/persistence/migrations';

describe('user-data migrations', () => {
    it('defines the first schema with guest data and playlist tables', () => {
        expect(USER_DATA_MIGRATIONS.length).toBeGreaterThanOrEqual(2);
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
        expect(USER_DATA_MIGRATIONS[1]?.version).toBe(2);
        expect(USER_DATA_MIGRATIONS[1]?.sql).toContain('queue_item_id');
        expect(USER_DATA_MIGRATIONS.every((migration) => migration.sql.trim().length > 0)).toBe(true);
    });

    it('applies only missing migrations under a transaction', async () => {
        const queries: string[] = [];
        const db: MigrationDatabase = {
            async unsafe<T = unknown>(query: string): Promise<T[]> {
                queries.push(query);
                if (query.includes('SELECT version, checksum FROM schema_migrations')) {
                    return [{ version: 1 }, { version: 2 }] as T[];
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
        expect(queries).toContain('SELECT version, checksum FROM schema_migrations ORDER BY version');
        expect(queries.at(-1)).toBe('COMMIT');
        expect(queries.some((query) => query.includes('INSERT INTO schema_migrations'))).toBe(false);
    });

    it('rejects an already-applied migration when its checksum changes', async () => {
        const db: MigrationDatabase = {
            async unsafe<T = unknown>(query: string): Promise<T[]> {
                if (query.includes('SELECT version, checksum FROM schema_migrations')) {
                    return [{ version: 1, checksum: 'tampered' }] as T[];
                }
                return [];
            },
            async begin<T>(callback: (transaction: MigrationDatabase) => Promise<T>): Promise<T> {
                return callback(db);
            },
        };

        await expect(applyUserDataMigrations(db)).rejects.toThrow(/checksum/i);
    });
});
