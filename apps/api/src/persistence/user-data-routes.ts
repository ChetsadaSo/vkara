import { Elysia } from 'elysia';
import { z } from 'zod';

import { captureUnexpected } from '@/sentry';
import { createContextLogger } from '@/utils/logger';
import { env } from '@/env';

import { userDataDb } from './database';
import {
    createIdentityToken,
    hashIdentityToken,
    parseIdentityCookie,
    serializeIdentityCookie,
} from './guest-identity';
import {
    createUserDataRepository,
    type UserDataProvider,
    type UserDataRepository,
    type VideoMetadataInput,
} from './user-data-repository';

const logger = createContextLogger('UserData');

const videoMetadataSchema = z.object({
    videoId: z.string().trim().min(1).max(128),
    provider: z.enum(['youtube', 'tiktok']).optional(),
    title: z.string().trim().min(1).max(500),
    channelName: z.string().trim().max(200).nullable().optional(),
    thumbnailUrl: z.string().url().max(2_000).nullable().optional(),
    durationSeconds: z.number().int().nonnegative().max(86_400).nullable().optional(),
});

const searchSchema = z.object({
    query: z.string().trim().min(1).max(200),
    provider: z.enum(['youtube', 'tiktok']).optional(),
});

const playlistCreateSchema = z.object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable().optional(),
});

const playlistUpdateSchema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    visibility: z.enum(['private', 'shared']).optional(),
});

const playlistParamsSchema = z.object({ playlistId: z.string().uuid() });
const itemParamsSchema = playlistParamsSchema.extend({ videoId: z.string().min(1).max(128) });
const sharedPlaylistParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/u) });

const emptySnapshot = {
    enabled: false,
    favorites: [],
    playHistory: [],
    searchHistory: [],
    playlists: [],
} as const;

export type UserDataElysiaOptions = {
    repository?: UserDataRepository | null;
};

function readDeviceId(request: Request): string | null {
    const value = request.headers.get('x-vkara-device-id')?.trim();
    return value ? value.slice(0, 128) : null;
}

function setCookieHeader(set: { headers: Record<string, string | number> }, value: string): void {
    set.headers['set-cookie'] = value;
}

export function createUserDataElysia(options: UserDataElysiaOptions = {}) {
    const repository =
        options.repository === undefined
            ? userDataDb
                ? createUserDataRepository(userDataDb)
                : null
            : options.repository;

    async function resolveIdentity(
        request: Request,
        set: { headers: Record<string, string | number> },
    ): Promise<string | null> {
        if (!repository) {
            return null;
        }

        const currentToken = parseIdentityCookie(request.headers.get('cookie'));
        if (currentToken) {
            const currentIdentity = await repository.resolveGuestIdentity(
                hashIdentityToken(currentToken),
                readDeviceId(request),
            );
            if (currentIdentity) {
                return currentIdentity;
            }
        }

        const freshToken = createIdentityToken();
        const identityId = await repository.resolveGuestIdentity(
            hashIdentityToken(freshToken),
            readDeviceId(request),
        );
        if (identityId) {
            setCookieHeader(
                set,
                serializeIdentityCookie(freshToken, { secure: env.NODE_ENV === 'production' }),
            );
        }
        return identityId;
    }

    async function getIdentityOrDisabled(
        request: Request,
        set: { headers: Record<string, string | number> },
    ): Promise<{ identityId: string } | { disabled: true }> {
        if (!repository) {
            return { disabled: true };
        }
        const identityId = await resolveIdentity(request, set);
        return identityId ? { identityId } : { disabled: true };
    }

    function mapError(set: { status?: number | string }, operation: string, error: unknown) {
        set.status = 500;
        logger.error(`Persistent user data operation failed: ${operation}`, { error });
        captureUnexpected(error, { tags: { area: 'user-data', op: operation }, level: 'warning' });
        return { error: 'user_data_unavailable' };
    }

    function videoFromBody(body: z.infer<typeof videoMetadataSchema>): VideoMetadataInput {
        return {
            videoId: body.videoId,
            provider: body.provider as UserDataProvider | undefined,
            title: body.title,
            channelName: body.channelName,
            thumbnailUrl: body.thumbnailUrl,
            durationSeconds: body.durationSeconds,
        };
    }

    return new Elysia({ name: 'user-data' })
        .get('/user-data', async ({ request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                return emptySnapshot;
            }
            try {
                return { enabled: true, ...(await repository!.getSnapshot(identity.identityId)) };
            } catch (error) {
                return mapError(set, 'snapshot', error);
            }
        })
        .post(
            '/user-data/favorites',
            async ({ body, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    return { enabled: false, persisted: false };
                }
                try {
                    return {
                        enabled: true,
                        favorite: await repository!.addFavorite(
                            identity.identityId,
                            videoFromBody(body),
                        ),
                    };
                } catch (error) {
                    return mapError(set, 'favorite-add', error);
                }
            },
            { body: videoMetadataSchema },
        )
        .delete('/user-data/favorites/:videoId', async ({ params, request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                return { enabled: false, persisted: false };
            }
            try {
                await repository!.removeFavorite(identity.identityId, params.videoId);
                return { enabled: true, removed: true };
            } catch (error) {
                return mapError(set, 'favorite-remove', error);
            }
        })
        .post(
            '/user-data/history',
            async ({ body, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    return { enabled: false, persisted: false };
                }
                try {
                    return {
                        enabled: true,
                        history: await repository!.recordPlay(
                            identity.identityId,
                            videoFromBody(body.video),
                            body.roomId,
                        ),
                    };
                } catch (error) {
                    return mapError(set, 'history-record', error);
                }
            },
            {
                body: z.object({
                    roomId: z.string().trim().max(64).nullable().optional(),
                    video: videoMetadataSchema,
                }),
            },
        )
        .post(
            '/user-data/searches',
            async ({ body, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    return { enabled: false, persisted: false };
                }
                try {
                    return {
                        enabled: true,
                        search: await repository!.recordSearch(
                            identity.identityId,
                            body.query,
                            body.provider,
                        ),
                    };
                } catch (error) {
                    return mapError(set, 'search-record', error);
                }
            },
            { body: searchSchema },
        )
        .post(
            '/user-data/playlists',
            async ({ body, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    return { enabled: false, persisted: false };
                }
                try {
                    return {
                        enabled: true,
                        playlist: await repository!.createPlaylist(
                            identity.identityId,
                            body.name,
                            body.description,
                        ),
                    };
                } catch (error) {
                    return mapError(set, 'playlist-create', error);
                }
            },
            { body: playlistCreateSchema },
        )
        .get('/user-data/playlists/:playlistId', async ({ params, request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                set.status = 404;
                return { error: 'not_found' };
            }
            try {
                const playlist = await repository!.getPlaylist(identity.identityId, params.playlistId);
                if (!playlist) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                return { enabled: true, playlist };
            } catch (error) {
                return mapError(set, 'playlist-get', error);
            }
        }, { params: playlistParamsSchema })
        .patch(
            '/user-data/playlists/:playlistId',
            async ({ body, params, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                try {
                    const playlist = await repository!.updatePlaylist(
                        identity.identityId,
                        params.playlistId,
                        body,
                    );
                    if (!playlist) {
                        set.status = 404;
                        return { error: 'not_found' };
                    }
                    return { enabled: true, playlist };
                } catch (error) {
                    return mapError(set, 'playlist-update', error);
                }
            },
            { body: playlistUpdateSchema, params: playlistParamsSchema },
        )
        .delete('/user-data/playlists/:playlistId', async ({ params, request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                set.status = 404;
                return { error: 'not_found' };
            }
            try {
                const removed = await repository!.deletePlaylist(identity.identityId, params.playlistId);
                if (!removed) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                return { enabled: true, removed: true };
            } catch (error) {
                return mapError(set, 'playlist-delete', error);
            }
        }, { params: playlistParamsSchema })
        .post(
            '/user-data/playlists/:playlistId/items',
            async ({ body, params, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                try {
                    const playlist = await repository!.addPlaylistItem(
                        identity.identityId,
                        params.playlistId,
                        videoFromBody(body),
                    );
                    if (!playlist) {
                        set.status = 404;
                        return { error: 'not_found' };
                    }
                    return { enabled: true, playlist };
                } catch (error) {
                    return mapError(set, 'playlist-item-add', error);
                }
            },
            { body: videoMetadataSchema, params: playlistParamsSchema },
        )
        .delete(
            '/user-data/playlists/:playlistId/items/:videoId',
            async ({ params, request, set }) => {
                const identity = await getIdentityOrDisabled(request, set);
                if ('disabled' in identity) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                try {
                    const removed = await repository!.removePlaylistItem(
                        identity.identityId,
                        params.playlistId,
                        params.videoId,
                    );
                    if (!removed) {
                        set.status = 404;
                        return { error: 'not_found' };
                    }
                    return { enabled: true, removed: true };
                } catch (error) {
                    return mapError(set, 'playlist-item-remove', error);
                }
            },
            { params: itemParamsSchema },
        )
        .post('/user-data/playlists/:playlistId/share', async ({ params, request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                set.status = 404;
                return { error: 'not_found' };
            }
            try {
                const token = await repository!.createShareLink(identity.identityId, params.playlistId);
                if (!token) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                return { enabled: true, token };
            } catch (error) {
                return mapError(set, 'playlist-share', error);
            }
        }, { params: playlistParamsSchema })
        .delete('/user-data/playlists/:playlistId/share', async ({ params, request, set }) => {
            const identity = await getIdentityOrDisabled(request, set);
            if ('disabled' in identity) {
                set.status = 404;
                return { error: 'not_found' };
            }
            try {
                const revoked = await repository!.revokeShareLinks(
                    identity.identityId,
                    params.playlistId,
                );
                if (!revoked) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                return { enabled: true, revoked: true };
            } catch (error) {
                return mapError(set, 'playlist-share-revoke', error);
            }
        }, { params: playlistParamsSchema })
        .get('/shared-playlists/:token', async ({ params, set }) => {
            set.headers['cache-control'] = 'no-store';
            if (!repository) {
                set.status = 404;
                return { error: 'not_found' };
            }
            try {
                const playlist = await repository.getSharedPlaylist(params.token);
                if (!playlist) {
                    set.status = 404;
                    return { error: 'not_found' };
                }
                return { enabled: true, playlist };
            } catch (error) {
                return mapError(set, 'playlist-share-get', error);
            }
        }, { params: sharedPlaylistParamsSchema });
}

export const userDataElysia = createUserDataElysia();
