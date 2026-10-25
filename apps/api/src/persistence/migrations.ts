import { createHash } from 'node:crypto';

export type Migration = {
    version: number;
    name: string;
    sql: string;
};

export type MigrationDatabase = {
    unsafe<T = unknown>(query: string): Promise<T[]>;
    begin?<T>(callback: (transaction: MigrationDatabase) => Promise<T>): Promise<T>;
};

const ADVISORY_LOCK_KEY = 74199501;

export function getMigrationChecksum(migration: Migration): string {
    return createHash('sha256')
        .update(`${migration.version}\0${migration.name}\0${migration.sql}`, 'utf8')
        .digest('hex');
}

export const USER_DATA_MIGRATIONS: readonly Migration[] = [
    {
        version: 1,
        name: 'guest-user-data',
        sql: `
CREATE TABLE IF NOT EXISTS guest_identities (
    id BIGSERIAL PRIMARY KEY,
    guest_key_hash TEXT NOT NULL UNIQUE,
    account_id TEXT,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identity_devices (
    identity_id BIGINT NOT NULL REFERENCES guest_identities(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (identity_id, device_id)
);

CREATE TABLE IF NOT EXISTS media_metadata (
    video_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'youtube',
    title TEXT NOT NULL,
    channel_name TEXT,
    thumbnail_url TEXT,
    duration_seconds INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS favorites (
    identity_id BIGINT NOT NULL REFERENCES guest_identities(id) ON DELETE CASCADE,
    video_id TEXT NOT NULL REFERENCES media_metadata(video_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (identity_id, video_id)
);

CREATE TABLE IF NOT EXISTS play_history (
    id BIGSERIAL PRIMARY KEY,
    identity_id BIGINT NOT NULL REFERENCES guest_identities(id) ON DELETE CASCADE,
    room_id TEXT,
    video_id TEXT NOT NULL,
    title TEXT NOT NULL,
    channel_name TEXT,
    thumbnail_url TEXT,
    provider TEXT NOT NULL DEFAULT 'youtube',
    duration_seconds INTEGER,
    played_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS search_history (
    id BIGSERIAL PRIMARY KEY,
    identity_id BIGINT NOT NULL REFERENCES guest_identities(id) ON DELETE CASCADE,
    query TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'youtube',
    searched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    identity_id BIGINT NOT NULL REFERENCES guest_identities(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS playlist_items (
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    video_id TEXT NOT NULL REFERENCES media_metadata(video_id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (playlist_id, video_id),
    UNIQUE (playlist_id, position)
);

CREATE TABLE IF NOT EXISTS playlist_share_links (
    token_hash TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS identity_devices_device_idx ON identity_devices (device_id);
CREATE INDEX IF NOT EXISTS favorites_identity_created_idx ON favorites (identity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS play_history_identity_played_idx ON play_history (identity_id, played_at DESC);
CREATE INDEX IF NOT EXISTS search_history_identity_searched_idx ON search_history (identity_id, searched_at DESC);
CREATE INDEX IF NOT EXISTS playlists_identity_updated_idx ON playlists (identity_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS playlist_items_playlist_position_idx ON playlist_items (playlist_id, position);
CREATE INDEX IF NOT EXISTS playlist_share_links_playlist_idx ON playlist_share_links (playlist_id);
`,
    },
    {
        version: 2,
        name: 'attribution-and-share-permissions',
        sql: `
ALTER TABLE play_history ADD COLUMN IF NOT EXISTS queue_item_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS play_history_identity_room_item_idx
    ON play_history (identity_id, room_id, queue_item_id)
    WHERE room_id IS NOT NULL AND queue_item_id IS NOT NULL;

ALTER TABLE media_metadata
    ADD COLUMN IF NOT EXISTS metadata_fetched_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE playlist_share_links
    ADD COLUMN IF NOT EXISTS permission TEXT NOT NULL DEFAULT 'view';
DO $$
BEGIN
    ALTER TABLE playlist_share_links
        ADD CONSTRAINT playlist_share_links_permission_check
        CHECK (permission IN ('view', 'edit'));
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
CREATE INDEX IF NOT EXISTS playlist_share_links_active_idx
    ON playlist_share_links (playlist_id, revoked_at, expires_at);
`,
    },
] as const;

async function runMigrations(db: MigrationDatabase): Promise<void> {
    await db.unsafe(`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`);
    await db.unsafe(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            checksum TEXT,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    `);
    await db.unsafe(
        'ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT',
    );

    const appliedRows = await db.unsafe<{ version: number; checksum?: string | null }>(
        'SELECT version, checksum FROM schema_migrations ORDER BY version',
    );
    const applied = new Map(appliedRows.map((row) => [Number(row.version), row]));

    for (const migration of USER_DATA_MIGRATIONS) {
        const existing = applied.get(migration.version);
        const checksum = getMigrationChecksum(migration);
        if (existing) {
            if (existing.checksum && existing.checksum !== checksum) {
                throw new Error(`Migration ${migration.version} checksum mismatch`);
            }
            if (!existing.checksum) {
                await db.unsafe(
                    `UPDATE schema_migrations SET checksum = '${checksum}' WHERE version = ${migration.version}`,
                );
            }
            continue;
        }
        await db.unsafe(migration.sql);
        await db.unsafe(
            `INSERT INTO schema_migrations (version, name, checksum) VALUES (${migration.version}, '${migration.name}', '${checksum}')`,
        );
    }
}

export async function applyUserDataMigrations(db: MigrationDatabase): Promise<void> {
    if (db.begin) {
        await db.begin((transaction) => runMigrations(transaction));
        return;
    }
    await runMigrations(db);
}
