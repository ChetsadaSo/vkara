import type { YouTubeVideo } from '@vkara/youtube';

import { apiDelete, apiGet, apiPatch, apiPost } from './client/api-client';

export type UserDataProvider = 'youtube' | 'tiktok';
export type UserDataSharePermission = 'view' | 'edit';

export type UserDataVideo = {
    videoId: string;
    provider: UserDataProvider;
    title: string;
    channelName: string | null;
    thumbnailUrl: string | null;
    durationSeconds: number | null;
};

export type UserDataFavorite = UserDataVideo & { createdAt: string };

export type UserDataHistoryEntry = UserDataVideo & {
    roomId: string | null;
    queueItemId?: string | null;
    playedAt: string;
};

export type UserDataSearchEntry = {
    id: string;
    query: string;
    provider: UserDataProvider;
    searchedAt: string;
};

export type UserDataPlaylist = {
    id: string;
    name: string;
    description: string | null;
    visibility: 'private' | 'shared';
    itemCount: number;
    createdAt: string;
    updatedAt: string;
};

export type UserDataPlaylistDetail = UserDataPlaylist & {
    items: Array<UserDataVideo & { position: number; addedAt: string }>;
};

export type UserDataSnapshot = {
    enabled: boolean;
    favorites: UserDataFavorite[];
    playHistory: UserDataHistoryEntry[];
    searchHistory: UserDataSearchEntry[];
    playlists: UserDataPlaylist[];
};

export type UserDataResponse<T> = { enabled: boolean } & T;

type UserDataVideoSource = Omit<YouTubeVideo, 'channels' | 'thumbnails'> & {
    channels: ReadonlyArray<YouTubeVideo['channels'][number]>;
    thumbnails: ReadonlyArray<YouTubeVideo['thumbnails'][number]>;
};

export function toUserDataVideo(video: UserDataVideoSource): UserDataVideo {
    return {
        videoId: video.id,
        provider: video.source ?? 'youtube',
        title: video.title,
        channelName: video.channels[0]?.name ?? null,
        thumbnailUrl: video.thumbnails.at(-1)?.url ?? null,
        durationSeconds: video.duration,
    };
}

function formatDuration(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    const remainder = String(total % 60).padStart(2, '0');
    return `${minutes}:${remainder}`;
}

export function fromUserDataVideo(video: UserDataVideo): YouTubeVideo {
    const duration = video.durationSeconds ?? 0;
    return {
        id: video.videoId,
        duration,
        duration_formatted: formatDuration(duration),
        title: video.title,
        type: 'video',
        uploadedAt: '',
        url:
            video.provider === 'youtube'
                ? `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}`
                : `https://www.tiktok.com/video/${encodeURIComponent(video.videoId)}`,
        views: 0,
        channels: [{ name: video.channelName ?? '—', verified: false }],
        thumbnails: video.thumbnailUrl ? [{ url: video.thumbnailUrl }] : [],
        source: video.provider,
    };
}

export function toUserDataVideoBody(video: YouTubeVideo): UserDataVideo {
    return toUserDataVideo(video);
}

export function fetchUserData(): Promise<UserDataSnapshot> {
    return apiGet<UserDataSnapshot>('/user-data');
}

export function addFavorite(video: YouTubeVideo): Promise<UserDataResponse<{ favorite: UserDataFavorite }>> {
    return apiPost('/user-data/favorites', toUserDataVideoBody(video));
}

export function removeFavorite(videoId: string): Promise<UserDataResponse<{ removed: boolean }>> {
    return apiDelete(`/user-data/favorites/${encodeURIComponent(videoId)}`);
}

export function recordPlay(
    video: YouTubeVideo,
    roomId?: string | null,
    queueItemId?: string | null,
): Promise<UserDataResponse<{ history: UserDataHistoryEntry }>> {
    return apiPost('/user-data/history', {
        roomId: roomId ?? null,
        queueItemId: queueItemId ?? null,
        video: toUserDataVideoBody(video),
    });
}

export function recordSearch(
    query: string,
    provider: UserDataProvider = 'youtube',
): Promise<UserDataResponse<{ search: UserDataSearchEntry }>> {
    return apiPost('/user-data/searches', { query, provider });
}

export function createPlaylist(
    name: string,
    description?: string | null,
): Promise<UserDataResponse<{ playlist: UserDataPlaylist }>> {
    return apiPost('/user-data/playlists', { name, description: description ?? null });
}

export function updatePlaylist(
    playlistId: string,
    input: { name?: string; description?: string | null; visibility?: 'private' | 'shared' },
): Promise<UserDataResponse<{ playlist: UserDataPlaylist }>> {
    return apiPatch(`/user-data/playlists/${encodeURIComponent(playlistId)}`, input);
}

export function deletePlaylist(
    playlistId: string,
): Promise<UserDataResponse<{ removed: boolean }>> {
    return apiDelete(`/user-data/playlists/${encodeURIComponent(playlistId)}`);
}

export function fetchPlaylist(playlistId: string): Promise<
    UserDataResponse<{ playlist: UserDataPlaylistDetail }>
> {
    return apiGet(`/user-data/playlists/${encodeURIComponent(playlistId)}`);
}

export function addPlaylistItem(
    playlistId: string,
    video: YouTubeVideo,
): Promise<UserDataResponse<{ playlist: UserDataPlaylistDetail }>> {
    return apiPost(
        `/user-data/playlists/${encodeURIComponent(playlistId)}/items`,
        toUserDataVideoBody(video),
    );
}

export function removePlaylistItem(
    playlistId: string,
    videoId: string,
): Promise<UserDataResponse<{ removed: boolean }>> {
    return apiDelete(
        `/user-data/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(videoId)}`,
    );
}

export function createPlaylistShareLink(
    playlistId: string,
    permission: UserDataSharePermission = 'view',
): Promise<UserDataResponse<{ token: string; permission: UserDataSharePermission }>> {
    return apiPost(`/user-data/playlists/${encodeURIComponent(playlistId)}/share`, { permission });
}

export function revokePlaylistShareLinks(
    playlistId: string,
): Promise<UserDataResponse<{ revoked: boolean }>> {
    return apiDelete(`/user-data/playlists/${encodeURIComponent(playlistId)}/share`);
}

export function fetchSharedPlaylist(token: string): Promise<
    UserDataResponse<{ playlist: UserDataPlaylistDetail; permission: UserDataSharePermission }>
> {
    return apiGet(`/shared-playlists/${encodeURIComponent(token)}`);
}
