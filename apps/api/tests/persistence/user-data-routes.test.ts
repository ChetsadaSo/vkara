import { describe, expect, it, vi } from 'vitest';

import { createUserDataElysia } from '@/persistence/user-data-routes';
import type { UserDataRepository } from '@/persistence/user-data-repository';

describe('user-data routes', () => {
    it('returns a safe disabled response when PostgreSQL persistence is off', async () => {
        const app = createUserDataElysia({ repository: null });
        const response = await app.handle(new Request('http://localhost/user-data'));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            enabled: false,
            favorites: [],
            playHistory: [],
            searchHistory: [],
            playlists: [],
        });
    });

    it('exposes only the guest data surface, not database/admin endpoints', () => {
        const app = createUserDataElysia({ repository: null });
        const routes = app.routes.map((route) => `${route.method} ${route.path}`);

        expect(routes).toEqual(
            expect.arrayContaining([
                'GET /user-data',
                'POST /user-data/favorites',
                'DELETE /user-data/favorites/:videoId',
                'POST /user-data/history',
                'POST /user-data/searches',
                'POST /user-data/playlists',
                'DELETE /user-data/playlists/:playlistId/share',
                'GET /shared-playlists/:token',
            ]),
        );
        expect(routes.some((route) => route.includes('/admin'))).toBe(false);
        expect(routes.some((route) => route.includes('DATABASE_URL'))).toBe(false);
    });

    it('marks shared playlist responses as non-cacheable', async () => {
        const playlist = {
            id: '3f7c5b9a-2e92-45ab-a0a1-1dc6f2a0c55e',
            name: 'Party set',
            description: null,
            visibility: 'shared' as const,
            itemCount: 1,
            createdAt: '2026-10-25T00:00:00.000Z',
            updatedAt: '2026-10-25T00:00:00.000Z',
            items: [],
        };
        const repository = {
            getSharedPlaylistAccess: vi.fn().mockResolvedValue({
                playlist,
                permission: 'edit',
            }),
        } as unknown as UserDataRepository;
        const app = createUserDataElysia({ repository });

        const response = await app.handle(
            new Request('http://localhost/shared-playlists/abcdefghijklmnopqrstuvwxyz123456'),
        );

        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).toEqual({ enabled: true, playlist, permission: 'edit' });
    });

    it('lets the owner revoke active share links', async () => {
        const revokeShareLinks = vi.fn().mockResolvedValue(true);
        const repository = {
            resolveGuestIdentity: vi.fn().mockResolvedValue('42'),
            revokeShareLinks,
        } as unknown as UserDataRepository;
        const app = createUserDataElysia({ repository });
        const playlistId = '3f7c5b9a-2e92-45ab-a0a1-1dc6f2a0c55e';

        const response = await app.handle(
            new Request(`http://localhost/user-data/playlists/${playlistId}/share`, {
                method: 'DELETE',
            }),
        );

        expect(response.status).toBe(200);
        expect(revokeShareLinks).toHaveBeenCalledWith('42', playlistId);
        expect(await response.json()).toEqual({ enabled: true, revoked: true });
    });

    it('rejects edits through a view-only share link at the API boundary', async () => {
        const updatePlaylist = vi.fn();
        const repository = {
            getSharedPlaylistAccess: vi.fn().mockResolvedValue({
                playlist: {
                    id: '3f7c5b9a-2e92-45ab-a0a1-1dc6f2a0c55e',
                    name: 'Party set',
                    description: null,
                    visibility: 'shared',
                    itemCount: 0,
                    createdAt: '2026-10-25T00:00:00.000Z',
                    updatedAt: '2026-10-25T00:00:00.000Z',
                    items: [],
                },
                permission: 'view',
                ownerIdentityId: '42',
            }),
            updatePlaylist,
        } as unknown as UserDataRepository;
        const app = createUserDataElysia({ repository });

        const response = await app.handle(
            new Request('http://localhost/shared-playlists/abcdefghijklmnopqrstuvwxyz123456', {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: 'Changed' }),
            }),
        );

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: 'forbidden' });
        expect(updatePlaylist).not.toHaveBeenCalled();
    });
});
