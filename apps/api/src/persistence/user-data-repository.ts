import { createHash, randomUUID, randomBytes } from 'node:crypto';

import type { UserDataDatabase } from './database';

export type UserDataProvider = 'youtube' | 'tiktok';

export type VideoMetadataInput = {
    videoId: string;
    provider?: UserDataProvider;
    title: string;
    channelName?: string | null;
    thumbnailUrl?: string | null;
    durationSeconds?: number | null;
};

export type StoredVideoMetadata = {
    videoId: string;
    provider: UserDataProvider;
    title: string;
    channelName: string | null;
    thumbnailUrl: string | null;
    durationSeconds: number | null;
};

export type FavoriteRecord = StoredVideoMetadata & { createdAt: string };

export type PlayHistoryRecord = StoredVideoMetadata & {
    roomId: string | null;
    queueItemId?: string | null;
    playedAt: string;
};

export type PlaylistSharePermission = 'view' | 'edit';

export type SharedPlaylistAccess = {
    playlist: PlaylistDetail;
    permission: PlaylistSharePermission;
    ownerIdentityId: string;
};

export type SearchHistoryRecord = {
    id: string;
    query: string;
    provider: UserDataProvider;
    searchedAt: string;
};

export type PlaylistSummary = {
    id: string;
    name: string;
    description: string | null;
    visibility: 'private' | 'shared';
    itemCount: number;
    createdAt: string;
    updatedAt: string;
};

export type PlaylistDetail = PlaylistSummary & {
    items: Array<StoredVideoMetadata & { position: number; addedAt: string }>;
};

export type UserDataSnapshot = {
    favorites: FavoriteRecord[];
    playHistory: PlayHistoryRecord[];
    searchHistory: SearchHistoryRecord[];
    playlists: PlaylistSummary[];
};

export interface UserDataRepository {
    resolveGuestIdentity(guestKeyHash: string, deviceId?: string | null): Promise<string | null>;
    getSnapshot(identityId: string): Promise<UserDataSnapshot>;
    addFavorite(identityId: string, video: VideoMetadataInput): Promise<FavoriteRecord>;
    removeFavorite(identityId: string, videoId: string): Promise<void>;
    recordPlay(
        identityId: string,
        video: VideoMetadataInput,
        roomId?: string | null,
        queueItemId?: string | null,
    ): Promise<PlayHistoryRecord>;
    recordSearch(
        identityId: string,
        query: string,
        provider?: UserDataProvider,
    ): Promise<SearchHistoryRecord>;
    createPlaylist(
        identityId: string,
        name: string,
        description?: string | null,
    ): Promise<PlaylistSummary>;
    updatePlaylist(
        identityId: string,
        playlistId: string,
        input: { name?: string; description?: string | null; visibility?: 'private' | 'shared' },
    ): Promise<PlaylistSummary | null>;
    deletePlaylist(identityId: string, playlistId: string): Promise<boolean>;
    getPlaylist(identityId: string, playlistId: string): Promise<PlaylistDetail | null>;
    addPlaylistItem(
        identityId: string,
        playlistId: string,
        video: VideoMetadataInput,
    ): Promise<PlaylistDetail | null>;
    removePlaylistItem(identityId: string, playlistId: string, videoId: string): Promise<boolean>;
    createShareLink(
        identityId: string,
        playlistId: string,
        permission?: PlaylistSharePermission,
    ): Promise<string | null>;
    revokeShareLinks(identityId: string, playlistId: string): Promise<boolean>;
    getSharedPlaylist(token: string): Promise<PlaylistDetail | null>;
    getSharedPlaylistAccess(token: string): Promise<SharedPlaylistAccess | null>;
    reorderPlaylistItems(
        identityId: string,
        playlistId: string,
        videoIds: string[],
    ): Promise<PlaylistDetail | null>;
}

export function hashShareToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
}

type SqlClient = {
    unsafe<T = Record<string, unknown>>(
        query: string,
        parameters?: readonly unknown[],
    ): Promise<T[]>;
    begin<T>(callback: (transaction: SqlClient) => Promise<T>): Promise<T>;
};

type IdentityRow = { id: string | number };
type DateLike = Date | string | null | undefined;

const MAX_HISTORY = 100;
const MAX_SEARCH_HISTORY = 50;

function asId(value: string | number): string {
    return String(value);
}

function asIso(value: DateLike): string {
    if (value instanceof Date) {
        return value.toISOString();
    }
    return value ? new Date(value).toISOString() : new Date(0).toISOString();
}

function normalizeVideo(video: VideoMetadataInput): StoredVideoMetadata {
    return {
        videoId: video.videoId.trim(),
        provider: video.provider ?? 'youtube',
        title: video.title.trim(),
        channelName: video.channelName?.trim() || null,
        thumbnailUrl: video.thumbnailUrl?.trim() || null,
        durationSeconds: video.durationSeconds ?? null,
    };
}

function mapVideo(row: {
    video_id: string;
    provider: UserDataProvider;
    title: string;
    channel_name?: string | null;
    thumbnail_url?: string | null;
    duration_seconds?: number | null;
}): StoredVideoMetadata {
    return {
        videoId: row.video_id,
        provider: row.provider,
        title: row.title,
        channelName: row.channel_name ?? null,
        thumbnailUrl: row.thumbnail_url ?? null,
        durationSeconds: row.duration_seconds ?? null,
    };
}

function mapSummary(row: {
    id: string;
    name: string;
    description?: string | null;
    visibility: 'private' | 'shared';
    item_count?: number | string;
    created_at: DateLike;
    updated_at: DateLike;
}): PlaylistSummary {
    return {
        id: row.id,
        name: row.name,
        description: row.description ?? null,
        visibility: row.visibility,
        itemCount: Number(row.item_count ?? 0),
        createdAt: asIso(row.created_at),
        updatedAt: asIso(row.updated_at),
    };
}

export function createUserDataRepository(db: UserDataDatabase): UserDataRepository {
    const sql = db as unknown as SqlClient;

    async function upsertMedia(videoInput: VideoMetadataInput): Promise<StoredVideoMetadata> {
        const video = normalizeVideo(videoInput);
        await sql.unsafe(
            `INSERT INTO media_metadata
                (video_id, provider, title, channel_name, thumbnail_url, duration_seconds)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (video_id) DO UPDATE SET
                provider = EXCLUDED.provider,
                title = EXCLUDED.title,
                channel_name = EXCLUDED.channel_name,
                thumbnail_url = EXCLUDED.thumbnail_url,
                duration_seconds = EXCLUDED.duration_seconds,
                updated_at = now()`,
            [
                video.videoId,
                video.provider,
                video.title,
                video.channelName,
                video.thumbnailUrl,
                video.durationSeconds,
            ],
        );
        return video;
    }

    async function getPlaylistById(
        identityId: string,
        playlistId: string,
    ): Promise<PlaylistDetail | null> {
        const rows = await sql.unsafe<{
            id: string;
            name: string;
            description: string | null;
            visibility: 'private' | 'shared';
            item_count: number | string;
            created_at: DateLike;
            updated_at: DateLike;
        }>(
            `SELECT p.id, p.name, p.description, p.visibility, p.created_at, p.updated_at,
                    COUNT(pi.video_id)::int AS item_count
             FROM playlists p
             LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
             WHERE p.id = $1 AND p.identity_id = $2
             GROUP BY p.id`,
            [playlistId, identityId],
        );
        const row = rows[0];
        if (!row) {
            return null;
        }

        const itemRows = await sql.unsafe<{
            video_id: string;
            provider: UserDataProvider;
            title: string;
            channel_name: string | null;
            thumbnail_url: string | null;
            duration_seconds: number | null;
            position: number;
            added_at: DateLike;
        }>(
            `SELECT m.video_id, m.provider, m.title, m.channel_name, m.thumbnail_url,
                    m.duration_seconds, pi.position, pi.added_at
             FROM playlist_items pi
             JOIN media_metadata m ON m.video_id = pi.video_id
             WHERE pi.playlist_id = $1
             ORDER BY pi.position ASC`,
            [playlistId],
        );

        return {
            ...mapSummary(row),
            items: itemRows.map((item) => ({
                ...mapVideo(item),
                position: item.position,
                addedAt: asIso(item.added_at),
            })),
        };
    }

    return {
        async resolveGuestIdentity(guestKeyHash, deviceId) {
            const existing = await sql.unsafe<IdentityRow>(
                'SELECT id FROM guest_identities WHERE guest_key_hash = $1 LIMIT 1',
                [guestKeyHash],
            );
            let identityId = existing[0]?.id;

            if (identityId === undefined) {
                const created = await sql.unsafe<IdentityRow>(
                    `INSERT INTO guest_identities (guest_key_hash)
                     VALUES ($1)
                     ON CONFLICT (guest_key_hash) DO UPDATE SET last_seen_at = now()
                     RETURNING id`,
                    [guestKeyHash],
                );
                identityId = created[0]?.id;
            }

            if (identityId === undefined) {
                return null;
            }

            const normalizedId = asId(identityId);
            await sql.unsafe(
                'UPDATE guest_identities SET last_seen_at = now() WHERE id = $1',
                [normalizedId],
            );

            const normalizedDevice = deviceId?.trim().slice(0, 128);
            if (normalizedDevice) {
                await sql.unsafe(
                    `INSERT INTO identity_devices (identity_id, device_id)
                     VALUES ($1, $2)
                     ON CONFLICT (identity_id, device_id) DO UPDATE SET last_seen_at = now()`,
                    [normalizedId, normalizedDevice],
                );
            }

            return normalizedId;
        },

        async getSnapshot(identityId) {
            const [favoriteRows, historyRows, searchRows, playlistRows] = await Promise.all([
                sql.unsafe<{
                    video_id: string;
                    provider: UserDataProvider;
                    title: string;
                    channel_name: string | null;
                    thumbnail_url: string | null;
                    duration_seconds: number | null;
                    created_at: DateLike;
                }>(
                    `SELECT m.video_id, m.provider, m.title, m.channel_name, m.thumbnail_url,
                            m.duration_seconds, f.created_at
                     FROM favorites f
                     JOIN media_metadata m ON m.video_id = f.video_id
                     WHERE f.identity_id = $1
                     ORDER BY f.created_at DESC`,
                    [identityId],
                ),
                sql.unsafe<{
                    video_id: string;
                    provider: UserDataProvider;
                    title: string;
                    channel_name: string | null;
                    thumbnail_url: string | null;
                    duration_seconds: number | null;
                    room_id: string | null;
                    queue_item_id: string | null;
                    played_at: DateLike;
                }>(
                    `SELECT video_id, provider, title, channel_name, thumbnail_url,
                            duration_seconds, room_id, queue_item_id, played_at
                     FROM play_history
                     WHERE identity_id = $1
                     ORDER BY played_at DESC
                     LIMIT ${MAX_HISTORY}`,
                    [identityId],
                ),
                sql.unsafe<{
                    id: string | number;
                    query: string;
                    provider: UserDataProvider;
                    searched_at: DateLike;
                }>(
                    `SELECT id, query, provider, searched_at
                     FROM search_history
                     WHERE identity_id = $1
                     ORDER BY searched_at DESC
                     LIMIT ${MAX_SEARCH_HISTORY}`,
                    [identityId],
                ),
                sql.unsafe<{
                    id: string;
                    name: string;
                    description: string | null;
                    visibility: 'private' | 'shared';
                    item_count: number | string;
                    created_at: DateLike;
                    updated_at: DateLike;
                }>(
                    `SELECT p.id, p.name, p.description, p.visibility, p.created_at, p.updated_at,
                            COUNT(pi.video_id)::int AS item_count
                     FROM playlists p
                     LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
                     WHERE p.identity_id = $1
                     GROUP BY p.id
                     ORDER BY p.updated_at DESC`,
                    [identityId],
                ),
            ]);

            return {
                favorites: favoriteRows.map((row) => ({
                    ...mapVideo(row),
                    createdAt: asIso(row.created_at),
                })),
                playHistory: historyRows.map((row) => ({
                    ...mapVideo(row),
                    roomId: row.room_id,
                    queueItemId: row.queue_item_id,
                    playedAt: asIso(row.played_at),
                })),
                searchHistory: searchRows.map((row) => ({
                    id: asId(row.id),
                    query: row.query,
                    provider: row.provider,
                    searchedAt: asIso(row.searched_at),
                })),
                playlists: playlistRows.map(mapSummary),
            };
        },

        async addFavorite(identityId, videoInput) {
            const video = await upsertMedia(videoInput);
            const rows = await sql.unsafe<{ created_at: DateLike }>(
                `INSERT INTO favorites (identity_id, video_id)
                 VALUES ($1, $2)
                 ON CONFLICT (identity_id, video_id) DO UPDATE SET created_at = favorites.created_at
                 RETURNING created_at`,
                [identityId, video.videoId],
            );
            return {
                ...video,
                createdAt: asIso(rows[0]?.created_at),
            };
        },

        async removeFavorite(identityId, videoId) {
            await sql.unsafe('DELETE FROM favorites WHERE identity_id = $1 AND video_id = $2', [
                identityId,
                videoId,
            ]);
        },

        async recordPlay(identityId, videoInput, roomId, queueItemId) {
            const video = await upsertMedia(videoInput);
            const rows = await sql.unsafe<{ played_at: DateLike; queue_item_id: string | null }>(
                `INSERT INTO play_history
                    (identity_id, room_id, queue_item_id, video_id, title, channel_name, thumbnail_url, provider, duration_seconds)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT DO NOTHING
                 RETURNING played_at, queue_item_id`,
                [
                    identityId,
                    roomId?.trim() || null,
                    queueItemId?.trim() || null,
                    video.videoId,
                    video.title,
                    video.channelName,
                    video.thumbnailUrl,
                    video.provider,
                    video.durationSeconds,
                ],
            );
            const inserted = rows[0];
            const existing =
                inserted ||
                (
                    queueItemId && roomId
                        ? (
                              await sql.unsafe<{
                                  played_at: DateLike;
                                  queue_item_id: string | null;
                              }>(
                                  `SELECT played_at, queue_item_id
                                   FROM play_history
                                   WHERE identity_id = $1 AND room_id = $2 AND queue_item_id = $3
                                   LIMIT 1`,
                                  [identityId, roomId.trim(), queueItemId.trim()],
                              )
                          )[0]
                        : undefined
                );
            await sql.unsafe(
                `DELETE FROM play_history
                 WHERE identity_id = $1
                   AND id NOT IN (
                       SELECT id FROM play_history WHERE identity_id = $1 ORDER BY played_at DESC LIMIT ${MAX_HISTORY}
                   )`,
                [identityId],
            );
            return {
                ...video,
                roomId: roomId?.trim() || null,
                queueItemId: existing?.queue_item_id ?? queueItemId?.trim() ?? null,
                playedAt: asIso(existing?.played_at),
            };
        },

        async recordSearch(identityId, queryInput, provider = 'youtube') {
            const query = queryInput.trim();
            const rows = await sql.unsafe<{
                id: string | number;
                searched_at: DateLike;
            }>(
                `INSERT INTO search_history (identity_id, query, provider)
                 VALUES ($1, $2, $3)
                 RETURNING id, searched_at`,
                [identityId, query, provider],
            );
            await sql.unsafe(
                `DELETE FROM search_history
                 WHERE identity_id = $1
                   AND id NOT IN (
                       SELECT id FROM search_history WHERE identity_id = $1 ORDER BY searched_at DESC LIMIT ${MAX_SEARCH_HISTORY}
                   )`,
                [identityId],
            );
            return {
                id: asId(rows[0]?.id ?? randomUUID()),
                query,
                provider,
                searchedAt: asIso(rows[0]?.searched_at),
            };
        },

        async createPlaylist(identityId, nameInput, descriptionInput) {
            const id = randomUUID();
            const name = nameInput.trim();
            const description = descriptionInput?.trim() || null;
            const rows = await sql.unsafe<{
                id: string;
                name: string;
                description: string | null;
                visibility: 'private' | 'shared';
                created_at: DateLike;
                updated_at: DateLike;
            }>(
                `INSERT INTO playlists (id, identity_id, name, description)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id, name, description, visibility, created_at, updated_at`,
                [id, identityId, name, description],
            );
            return mapSummary({ ...rows[0]!, item_count: 0 });
        },

        async updatePlaylist(identityId, playlistId, input) {
            const existing = await sql.unsafe<{ id: string }>(
                'SELECT id FROM playlists WHERE id = $1 AND identity_id = $2',
                [playlistId, identityId],
            );
            if (!existing[0]) {
                return null;
            }
            const name = input.name?.trim();
            const description = input.description === undefined ? undefined : input.description?.trim() || null;
            const rows = await sql.unsafe<{
                id: string;
                name: string;
                description: string | null;
                visibility: 'private' | 'shared';
                created_at: DateLike;
                updated_at: DateLike;
                item_count: number | string;
            }>(
                `UPDATE playlists
                 SET name = COALESCE($3, name),
                     description = CASE WHEN $4::text IS NULL AND $5::boolean THEN NULL ELSE COALESCE($4, description) END,
                     visibility = COALESCE($6, visibility),
                     updated_at = now()
                 WHERE id = $1 AND identity_id = $2
                 RETURNING id, name, description, visibility, created_at, updated_at,
                           (SELECT COUNT(*)::int FROM playlist_items WHERE playlist_id = playlists.id) AS item_count`,
                [playlistId, identityId, name ?? null, description ?? null, input.description !== undefined, input.visibility ?? null],
            );
            return rows[0] ? mapSummary(rows[0]) : null;
        },

        async deletePlaylist(identityId, playlistId) {
            const rows = await sql.unsafe(
                'DELETE FROM playlists WHERE id = $1 AND identity_id = $2 RETURNING id',
                [playlistId, identityId],
            );
            return rows.length > 0;
        },

        async getPlaylist(identityId, playlistId) {
            return getPlaylistById(identityId, playlistId);
        },

        async addPlaylistItem(identityId, playlistId, videoInput) {
            const playlist = await getPlaylistById(identityId, playlistId);
            if (!playlist) {
                return null;
            }
            const video = await upsertMedia(videoInput);
            await sql.unsafe(
                `INSERT INTO playlist_items (playlist_id, video_id, position)
                 SELECT $1, $2, COALESCE(MAX(position) + 1, 0)
                 FROM playlist_items
                 WHERE playlist_id = $1
                 ON CONFLICT (playlist_id, video_id) DO NOTHING`,
                [playlistId, video.videoId],
            );
            await sql.unsafe('UPDATE playlists SET updated_at = now() WHERE id = $1', [playlistId]);
            return getPlaylistById(identityId, playlistId);
        },

        async removePlaylistItem(identityId, playlistId, videoId) {
            const playlist = await getPlaylistById(identityId, playlistId);
            if (!playlist) {
                return false;
            }
            const rows = await sql.unsafe(
                'DELETE FROM playlist_items WHERE playlist_id = $1 AND video_id = $2 RETURNING video_id',
                [playlistId, videoId],
            );
            if (rows.length > 0) {
                await sql.unsafe('UPDATE playlists SET updated_at = now() WHERE id = $1', [playlistId]);
            }
            return rows.length > 0;
        },

        async createShareLink(identityId, playlistId, permission = 'view') {
            const existing = await sql.unsafe<{ id: string }>(
                'SELECT id FROM playlists WHERE id = $1 AND identity_id = $2',
                [playlistId, identityId],
            );
            if (!existing[0]) {
                return null;
            }
            const token = randomBytes(24).toString('base64url');
            const tokenHash = hashShareToken(token);
            await sql.unsafe('UPDATE playlists SET visibility = \'shared\', updated_at = now() WHERE id = $1', [
                playlistId,
            ]);
            await sql.unsafe(
                'INSERT INTO playlist_share_links (token_hash, playlist_id, permission) VALUES ($1, $2, $3)',
                [tokenHash, playlistId, permission],
            );
            return token;
        },

        async revokeShareLinks(identityId, playlistId) {
            const owned = await sql.unsafe<{ id: string }>(
                'SELECT id FROM playlists WHERE id = $1 AND identity_id = $2',
                [playlistId, identityId],
            );
            if (!owned[0]) {
                return false;
            }
            await sql.unsafe(
                'UPDATE playlist_share_links SET revoked_at = now() WHERE playlist_id = $1 AND revoked_at IS NULL',
                [playlistId],
            );
            await sql.unsafe(
                "UPDATE playlists SET visibility = 'private', updated_at = now() WHERE id = $1",
                [playlistId],
            );
            return true;
        },

        async getSharedPlaylistAccess(token) {
            const tokenHash = hashShareToken(token);
            const rows = await sql.unsafe<{
                playlist_id: string;
                identity_id: string;
                permission: PlaylistSharePermission;
            }>(
                `SELECT sl.playlist_id, p.identity_id, sl.permission
                 FROM playlist_share_links sl
                 JOIN playlists p ON p.id = sl.playlist_id
                 WHERE sl.token_hash = $1
                   AND sl.revoked_at IS NULL
                   AND (sl.expires_at IS NULL OR sl.expires_at > now())
                   AND p.visibility = 'shared'`,
                [tokenHash],
            );
            const row = rows[0];
            if (!row) return null;
            const playlist = await getPlaylistById(row.identity_id, row.playlist_id);
            return playlist
                ? { playlist, permission: row.permission, ownerIdentityId: row.identity_id }
                : null;
        },

        async getSharedPlaylist(token) {
            const shared = await this.getSharedPlaylistAccess(token);
            return shared?.playlist ?? null;
        },

        async reorderPlaylistItems(identityId, playlistId, videoIds) {
            const playlist = await getPlaylistById(identityId, playlistId);
            if (!playlist) return null;
            const currentIds = playlist.items.map((item) => item.videoId);
            if (
                videoIds.length !== currentIds.length ||
                new Set(videoIds).size !== videoIds.length ||
                videoIds.some((videoId) => !currentIds.includes(videoId))
            ) {
                return null;
            }
            await sql.begin(async (transaction) => {
                await transaction.unsafe(
                    'UPDATE playlist_items SET position = position + 1000000 WHERE playlist_id = $1',
                    [playlistId],
                );
                for (const [position, videoId] of videoIds.entries()) {
                    await transaction.unsafe(
                        'UPDATE playlist_items SET position = $1 WHERE playlist_id = $2 AND video_id = $3',
                        [position, playlistId, videoId],
                    );
                }
                await transaction.unsafe(
                    'UPDATE playlists SET updated_at = now() WHERE id = $1',
                    [playlistId],
                );
            });
            return getPlaylistById(identityId, playlistId);
        },
    };
}
