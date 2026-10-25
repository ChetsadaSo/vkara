'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { YouTubeVideo } from '@vkara/youtube';

import { createMigratingPersistStorage } from '@/lib/persisted-storage';
import {
    addFavorite,
    addPlaylistItem,
    createPlaylist as createRemotePlaylist,
    createPlaylistShareLink,
    deletePlaylist as deleteRemotePlaylist,
    fetchPlaylist,
    fetchUserData,
    fromUserDataVideo,
    recordPlay as recordRemotePlay,
    recordSearch as recordRemoteSearch,
    removeFavorite,
    removePlaylistItem,
    revokePlaylistShareLinks,
    toUserDataVideo,
    updatePlaylist as updateRemotePlaylist,
    type UserDataFavorite,
    type UserDataHistoryEntry,
    type UserDataPlaylist,
    type UserDataPlaylistDetail,
    type UserDataProvider,
    type UserDataSharePermission,
    type UserDataSearchEntry,
} from '@/services/user-data-api';

const MAX_HISTORY = 100;
const MAX_SEARCH_HISTORY = 50;

type UserDataState = {
    syncEnabled: boolean | null;
    isHydrating: boolean;
    localImportCompleted: boolean;
    favorites: UserDataFavorite[];
    playHistory: UserDataHistoryEntry[];
    searchHistory: UserDataSearchEntry[];
    playlists: UserDataPlaylist[];
    playlistItems: Record<string, UserDataPlaylistDetail['items']>;

    hydrate: () => Promise<void>;
    isFavorite: (videoId: string) => boolean;
    toggleFavorite: (video: YouTubeVideo) => Promise<void>;
    recordPlay: (
        video: YouTubeVideo,
        roomId?: string | null,
        queueItemId?: string | null,
    ) => void;
    recordSearch: (query: string, provider?: UserDataProvider) => void;
    createPlaylist: (name: string, description?: string | null) => Promise<void>;
    updatePlaylist: (
        playlistId: string,
        input: { name?: string; description?: string | null; visibility?: 'private' | 'shared' },
    ) => Promise<void>;
    deletePlaylist: (playlistId: string) => Promise<void>;
    loadPlaylist: (playlistId: string) => Promise<UserDataPlaylistDetail | null>;
    addToPlaylist: (playlistId: string, video: YouTubeVideo) => Promise<void>;
    removeFromPlaylist: (playlistId: string, videoId: string) => Promise<void>;
    sharePlaylist: (
        playlistId: string,
        permission?: UserDataSharePermission,
    ) => Promise<string | null>;
    revokeShare: (playlistId: string) => Promise<void>;
};

const EMPTY_PERSISTED_STATE = {
    localImportCompleted: false,
    favorites: [] as UserDataFavorite[],
    playHistory: [] as UserDataHistoryEntry[],
    searchHistory: [] as UserDataSearchEntry[],
    playlists: [] as UserDataPlaylist[],
    playlistItems: {} as Record<string, UserDataPlaylistDetail['items']>,
};

let hydratePromise: Promise<void> | null = null;

function createLocalId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function mergeByVideoId<T extends { videoId: string }>(first: T[], second: T[]): T[] {
    const merged = new Map<string, T>();
    for (const item of [...first, ...second]) {
        if (!merged.has(item.videoId)) {
            merged.set(item.videoId, item);
        }
    }
    return [...merged.values()];
}

export const useUserDataStore = create(
    persist<UserDataState>(
        (set, get) => ({
            syncEnabled: null,
            isHydrating: false,
            ...EMPTY_PERSISTED_STATE,

            hydrate: async () => {
                if (hydratePromise) {
                    return hydratePromise;
                }

                hydratePromise = (async () => {
                    set({ isHydrating: true });
                    const localState = get();
                    try {
                        const remote = await fetchUserData();
                        if (!remote.enabled) {
                            set({ syncEnabled: false });
                            return;
                        }

                        const localFavorites = localState.favorites;
                        const importedHistory = localState.playHistory.slice(0, 10);
                        const importedSearches = localState.searchHistory.slice(0, 10);
                        if (!localState.localImportCompleted) {
                            await Promise.all([
                                ...localFavorites
                                    .filter(
                                        (local) =>
                                            !remote.favorites.some(
                                                (remoteFavorite) =>
                                                    remoteFavorite.videoId === local.videoId,
                                            ),
                                    )
                                    .map((favorite) =>
                                        addFavorite(fromUserDataVideo(favorite)).catch(
                                            () => undefined,
                                        ),
                                    ),
                                ...importedHistory.map((history) =>
                                    recordRemotePlay(
                                        fromUserDataVideo(history),
                                        history.roomId,
                                        history.queueItemId,
                                    ).catch(() => undefined),
                                ),
                                ...importedSearches.map((search) =>
                                    recordRemoteSearch(search.query, search.provider).catch(
                                        () => undefined,
                                    ),
                                ),
                            ]);
                        }

                        set({
                            syncEnabled: true,
                            favorites: mergeByVideoId(remote.favorites, localFavorites),
                            playHistory: [...remote.playHistory, ...importedHistory].slice(
                                0,
                                MAX_HISTORY,
                            ),
                            searchHistory: [...remote.searchHistory, ...localState.searchHistory].slice(
                                0,
                                MAX_SEARCH_HISTORY,
                            ),
                            playlists: remote.playlists,
                            localImportCompleted: true,
                        });
                    } catch (error) {
                        console.warn('User data sync unavailable; keeping local data', error);
                        set({ syncEnabled: false });
                    } finally {
                        set({ isHydrating: false });
                        hydratePromise = null;
                    }
                })();

                return hydratePromise;
            },

            isFavorite: (videoId) => get().favorites.some((favorite) => favorite.videoId === videoId),

            toggleFavorite: async (video) => {
                const saved = toUserDataVideo(video);
                const currentlyFavorite = get().isFavorite(saved.videoId);
                if (currentlyFavorite) {
                    set((state) => ({
                        favorites: state.favorites.filter(
                            (favorite) => favorite.videoId !== saved.videoId,
                        ),
                    }));
                    if (get().syncEnabled) {
                        await removeFavorite(saved.videoId).catch(() => undefined);
                    }
                    return;
                }

                const favorite: UserDataFavorite = {
                    ...saved,
                    createdAt: new Date().toISOString(),
                };
                set((state) => ({ favorites: [favorite, ...state.favorites] }));
                if (get().syncEnabled) {
                    const response = await addFavorite(video).catch(() => null);
                    if (response?.enabled && response.favorite) {
                        set((state) => ({
                            favorites: state.favorites.map((item) =>
                                item.videoId === saved.videoId ? response.favorite : item,
                            ),
                        }));
                    }
                }
            },

            recordPlay: (video, roomId, queueItemId) => {
                const saved = toUserDataVideo(video);
                const history: UserDataHistoryEntry = {
                    ...saved,
                    roomId: roomId ?? null,
                    queueItemId: queueItemId ?? null,
                    playedAt: new Date().toISOString(),
                };
                set((state) => ({ playHistory: [history, ...state.playHistory].slice(0, MAX_HISTORY) }));
                if (get().syncEnabled) {
                    void recordRemotePlay(video, roomId, queueItemId).catch(() => undefined);
                }
            },

            recordSearch: (query, provider = 'youtube') => {
                const normalized = query.trim();
                if (!normalized) return;
                const entry: UserDataSearchEntry = {
                    id: createLocalId(),
                    query: normalized,
                    provider,
                    searchedAt: new Date().toISOString(),
                };
                set((state) => ({
                    searchHistory: [
                        entry,
                        ...state.searchHistory.filter(
                            (item) =>
                                item.query.toLowerCase() !== normalized.toLowerCase() ||
                                item.provider !== provider,
                        ),
                    ].slice(0, MAX_SEARCH_HISTORY),
                }));
                if (get().syncEnabled) {
                    void recordRemoteSearch(normalized, provider).catch(() => undefined);
                }
            },

            createPlaylist: async (name, description) => {
                if (get().syncEnabled) {
                    const response = await createRemotePlaylist(name, description).catch(() => null);
                    if (response?.enabled && response.playlist) {
                        set((state) => ({ playlists: [response.playlist, ...state.playlists] }));
                        return;
                    }
                }
                const now = new Date().toISOString();
                set((state) => ({
                    playlists: [
                        {
                            id: createLocalId(),
                            name: name.trim(),
                            description: description?.trim() || null,
                            visibility: 'private',
                            itemCount: 0,
                            createdAt: now,
                            updatedAt: now,
                        },
                        ...state.playlists,
                    ],
                }));
            },

            updatePlaylist: async (playlistId, input) => {
                if (get().syncEnabled) {
                    const response = await updateRemotePlaylist(playlistId, input).catch(() => null);
                    if (response?.enabled && response.playlist) {
                        set((state) => ({
                            playlists: state.playlists.map((playlist) =>
                                playlist.id === playlistId ? response.playlist : playlist,
                            ),
                        }));
                        return;
                    }
                }
                set((state) => ({
                    playlists: state.playlists.map((playlist) =>
                        playlist.id === playlistId
                            ? {
                                  ...playlist,
                                  ...input,
                                  updatedAt: new Date().toISOString(),
                              }
                            : playlist,
                    ),
                }));
            },

            deletePlaylist: async (playlistId) => {
                set((state) => ({
                    playlists: state.playlists.filter((playlist) => playlist.id !== playlistId),
                    playlistItems: Object.fromEntries(
                        Object.entries(state.playlistItems).filter(([id]) => id !== playlistId),
                    ),
                }));
                if (get().syncEnabled) {
                    await deleteRemotePlaylist(playlistId).catch(() => undefined);
                }
            },

            loadPlaylist: async (playlistId) => {
                if (get().syncEnabled) {
                    const response = await fetchPlaylist(playlistId).catch(() => null);
                    if (response?.enabled && response.playlist) {
                        set((state) => ({
                            playlistItems: {
                                ...state.playlistItems,
                                [playlistId]: response.playlist.items,
                            },
                        }));
                        return response.playlist;
                    }
                }
                const playlist = get().playlists.find((item) => item.id === playlistId);
                if (!playlist) return null;
                return {
                    ...playlist,
                    items: get().playlistItems[playlistId] ?? [],
                };
            },

            addToPlaylist: async (playlistId, video) => {
                const saved = toUserDataVideo(video);
                if (get().syncEnabled) {
                    const response = await addPlaylistItem(playlistId, video).catch(() => null);
                    if (response?.enabled && response.playlist) {
                        set((state) => ({
                            playlists: state.playlists.map((playlist) =>
                                playlist.id === playlistId
                                    ? response.playlist
                                    : playlist,
                            ),
                            playlistItems: {
                                ...state.playlistItems,
                                [playlistId]: response.playlist.items,
                            },
                        }));
                        return;
                    }
                }
                set((state) => {
                    const current = state.playlistItems[playlistId] ?? [];
                    if (current.some((item) => item.videoId === saved.videoId)) return state;
                    const now = new Date().toISOString();
                    return {
                        playlists: state.playlists.map((playlist) =>
                            playlist.id === playlistId
                                ? { ...playlist, itemCount: playlist.itemCount + 1, updatedAt: now }
                                : playlist,
                        ),
                        playlistItems: {
                            ...state.playlistItems,
                            [playlistId]: [
                                ...current,
                                { ...saved, position: current.length, addedAt: now },
                            ],
                        },
                    };
                });
            },

            removeFromPlaylist: async (playlistId, videoId) => {
                set((state) => ({
                    playlistItems: {
                        ...state.playlistItems,
                        [playlistId]: (state.playlistItems[playlistId] ?? []).filter(
                            (item) => item.videoId !== videoId,
                        ),
                    },
                    playlists: state.playlists.map((playlist) =>
                        playlist.id === playlistId
                            ? { ...playlist, itemCount: Math.max(0, playlist.itemCount - 1) }
                            : playlist,
                    ),
                }));
                if (get().syncEnabled) {
                    await removePlaylistItem(playlistId, videoId).catch(() => undefined);
                }
            },

            sharePlaylist: async (playlistId, permission = 'view') => {
                if (!get().syncEnabled) return null;
                const response = await createPlaylistShareLink(playlistId, permission).catch(
                    () => null,
                );
                if (response?.enabled && response.token) {
                    set((state) => ({
                        playlists: state.playlists.map((playlist) =>
                            playlist.id === playlistId
                                ? {
                                      ...playlist,
                                      visibility: 'shared',
                                      updatedAt: new Date().toISOString(),
                                  }
                                : playlist,
                        ),
                    }));
                    return response.token;
                }
                return null;
            },

            revokeShare: async (playlistId) => {
                if (!get().syncEnabled) return;
                const response = await revokePlaylistShareLinks(playlistId).catch(() => null);
                if (!response?.enabled) return;
                set((state) => ({
                    playlists: state.playlists.map((playlist) =>
                        playlist.id === playlistId
                            ? {
                                  ...playlist,
                                  visibility: 'private',
                                  updatedAt: new Date().toISOString(),
                              }
                            : playlist,
                    ),
                }));
            },
        }),
        {
            name: 'vkara-user-data',
            version: 1,
            storage: createJSONStorage(() => createMigratingPersistStorage()),
            partialize: (state) => ({
                favorites: state.favorites,
                playHistory: state.playHistory,
                searchHistory: state.searchHistory,
                playlists: state.playlists,
                playlistItems: state.playlistItems,
                localImportCompleted: state.localImportCompleted,
            }) as UserDataState,
        },
    ),
);
