'use client';

import { useCallback, useState } from 'react';
import { Heart, Link2, ListPlus, Pencil, Plus, Trash2 } from 'lucide-react';

import { usePlayerAction } from '@/hooks/use-player-action';
import { copyTextToClipboard } from '@/lib/copy-text-to-clipboard';
import { buildLocalePrefixedPath } from '@/lib/locale-path';
import { fromUserDataVideo } from '@/services/user-data-api';
import { useCurrentLocale, useScopedI18n } from '@/locales/client';
import { useUserDataStore } from '@/store/userDataStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function LibrarySettingsRow() {
    const t = useScopedI18n('library');
    const locale = useCurrentLocale();
    const syncEnabled = useUserDataStore((state) => state.syncEnabled);
    const favorites = useUserDataStore((state) => state.favorites);
    const playHistory = useUserDataStore((state) => state.playHistory);
    const playlists = useUserDataStore((state) => state.playlists);
    const toggleFavorite = useUserDataStore((state) => state.toggleFavorite);
    const createPlaylist = useUserDataStore((state) => state.createPlaylist);
    const updatePlaylist = useUserDataStore((state) => state.updatePlaylist);
    const deletePlaylist = useUserDataStore((state) => state.deletePlaylist);
    const addToPlaylist = useUserDataStore((state) => state.addToPlaylist);
    const loadPlaylist = useUserDataStore((state) => state.loadPlaylist);
    const sharePlaylist = useUserDataStore((state) => state.sharePlaylist);
    const revokeShare = useUserDataStore((state) => state.revokeShare);
    const { handleAddVideoToQueue } = usePlayerAction();
    const [playlistName, setPlaylistName] = useState('');
    const [copiedPlaylistId, setCopiedPlaylistId] = useState<string | null>(null);
    const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
    const [editingPlaylistName, setEditingPlaylistName] = useState('');

    const handleCreatePlaylist = useCallback(async () => {
        const name = playlistName.trim();
        if (!name) return;
        await createPlaylist(name);
        setPlaylistName('');
    }, [createPlaylist, playlistName]);

    const handleQueuePlaylist = useCallback(
        async (playlistId: string) => {
            const playlist = await loadPlaylist(playlistId);
            playlist?.items.forEach((item) => handleAddVideoToQueue(fromUserDataVideo(item)));
        },
        [handleAddVideoToQueue, loadPlaylist],
    );

    const handleSharePlaylist = useCallback(
        async (playlistId: string, permission: 'view' | 'edit') => {
            const token = await sharePlaylist(playlistId, permission);
            if (!token || typeof window === 'undefined') return;
            const sharePath = buildLocalePrefixedPath(`/shared-playlists/${token}`, locale);
            const copied = await copyTextToClipboard(`${window.location.origin}${sharePath}`);
            if (copied) {
                setCopiedPlaylistId(playlistId);
                window.setTimeout(() => setCopiedPlaylistId(null), 2000);
            }
        },
        [locale, sharePlaylist],
    );

    const handleSavePlaylistName = useCallback(async () => {
        if (!editingPlaylistId || !editingPlaylistName.trim()) return;
        await updatePlaylist(editingPlaylistId, { name: editingPlaylistName.trim() });
        setEditingPlaylistId(null);
        setEditingPlaylistName('');
    }, [editingPlaylistId, editingPlaylistName, updatePlaylist]);

    const handleDeletePlaylist = useCallback(
        async (playlistId: string) => {
            if (typeof window !== 'undefined' && !window.confirm(t('deleteConfirm'))) return;
            await deletePlaylist(playlistId);
            if (editingPlaylistId === playlistId) {
                setEditingPlaylistId(null);
                setEditingPlaylistName('');
            }
        },
        [deletePlaylist, editingPlaylistId, t],
    );

    return (
        <div className="min-w-0 px-4 py-3.5">
            <div className="space-y-3">
                <div className="flex min-w-0 flex-wrap items-start gap-1.5">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{t('title')}</p>
                        <p className="text-xs text-muted-foreground">{t('description')}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                        {syncEnabled === null
                            ? t('syncing')
                            : syncEnabled
                              ? t('syncCloud')
                              : t('syncLocal')}
                    </span>
                </div>

                <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                        <Heart className="h-3.5 w-3.5" />
                        {t('favoritesTitle')}
                    </div>
                    {favorites.length === 0 ? (
                        <p className="text-xs text-muted-foreground">{t('noFavorites')}</p>
                    ) : (
                        <div className="space-y-1.5">
                            {favorites.slice(0, 8).map((favorite) => (
                                <div
                                    key={favorite.videoId}
                                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border bg-background/50 px-2 py-1.5"
                                >
                                    <span
                                        className="min-w-0 flex-1 basis-full truncate text-xs sm:basis-auto"
                                        title={favorite.title}
                                    >
                                        {favorite.title}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-[11px]"
                                        onClick={() =>
                                            handleAddVideoToQueue(fromUserDataVideo(favorite))
                                        }
                                    >
                                        <ListPlus className="h-3.5 w-3.5" />
                                        {t('queue')}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        aria-label={t('remove')}
                                        onClick={() =>
                                            void toggleFavorite(fromUserDataVideo(favorite))
                                        }
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                        <ListPlus className="h-3.5 w-3.5" />
                        {t('playHistoryTitle')}
                    </div>
                    {playHistory.length === 0 ? (
                        <p className="text-xs text-muted-foreground">{t('noPlayHistory')}</p>
                    ) : (
                        <div className="space-y-1.5">
                            {playHistory.slice(0, 8).map((history, index) => (
                                <div
                                    key={`${history.videoId}-${history.playedAt}-${index}`}
                                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border bg-background/50 px-2 py-1.5"
                                >
                                    <span
                                        className="min-w-0 flex-1 basis-full truncate text-xs sm:basis-auto"
                                        title={history.title}
                                    >
                                        {history.title}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-[11px]"
                                        onClick={() =>
                                            handleAddVideoToQueue(fromUserDataVideo(history))
                                        }
                                    >
                                        <ListPlus className="h-3.5 w-3.5" />
                                        {t('queue')}
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">
                        {t('playlistsTitle')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Input
                            value={playlistName}
                            onChange={(event) => setPlaylistName(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') void handleCreatePlaylist();
                            }}
                            placeholder={t('playlistNamePlaceholder')}
                            aria-label={t('playlistNamePlaceholder')}
                            className="h-8 min-w-0 flex-1 basis-48 text-xs"
                        />
                        <Button
                            type="button"
                            size="sm"
                            className="h-8 shrink-0 px-2"
                            onClick={() => void handleCreatePlaylist()}
                        >
                            <Plus className="h-3.5 w-3.5" />
                            {t('createPlaylist')}
                        </Button>
                    </div>
                    {playlists.length === 0 ? (
                        <p className="text-xs text-muted-foreground">{t('noPlaylists')}</p>
                    ) : (
                        <div className="space-y-1.5">
                            {playlists.map((playlist) => (
                                <div
                                    key={playlist.id}
                                    className="space-y-2 rounded-md border bg-background/50 px-2 py-2"
                                >
                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        {editingPlaylistId === playlist.id ? (
                                            <Input
                                                value={editingPlaylistName}
                                                onChange={(event) =>
                                                    setEditingPlaylistName(event.target.value)
                                                }
                                                onKeyDown={(event) => {
                                                    if (event.key === 'Enter')
                                                        void handleSavePlaylistName();
                                                    if (event.key === 'Escape')
                                                        setEditingPlaylistId(null);
                                                }}
                                                className="h-7 min-w-0 flex-1 text-xs"
                                                aria-label={t('playlistNamePlaceholder')}
                                            />
                                        ) : (
                                            <span className="min-w-0 flex-1 basis-full truncate text-xs font-medium sm:basis-auto">
                                                {playlist.name}
                                            </span>
                                        )}
                                        <span className="text-[11px] text-muted-foreground">
                                            {playlist.itemCount}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {editingPlaylistId === playlist.id ? (
                                            <>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 px-2 text-[11px]"
                                                    onClick={() => void handleSavePlaylistName()}
                                                >
                                                    {t('savePlaylist')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-7 px-2 text-[11px]"
                                                    onClick={() => setEditingPlaylistId(null)}
                                                >
                                                    {t('cancelEdit')}
                                                </Button>
                                            </>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-[11px]"
                                                onClick={() => {
                                                    setEditingPlaylistId(playlist.id);
                                                    setEditingPlaylistName(playlist.name);
                                                }}
                                            >
                                                <Pencil className="h-3.5 w-3.5" />
                                                {t('editPlaylist')}
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 px-2 text-[11px]"
                                            onClick={() =>
                                                void Promise.all(
                                                    favorites.map((favorite) =>
                                                        addToPlaylist(
                                                            playlist.id,
                                                            fromUserDataVideo(favorite),
                                                        ),
                                                    ),
                                                )
                                            }
                                        >
                                            <Heart className="h-3.5 w-3.5" />
                                            {t('addFavorites')}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 px-2 text-[11px]"
                                            onClick={() => void handleQueuePlaylist(playlist.id)}
                                        >
                                            <ListPlus className="h-3.5 w-3.5" />
                                            {t('queuePlaylist')}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-[11px]"
                                            onClick={() =>
                                                void handleSharePlaylist(playlist.id, 'view')
                                            }
                                        >
                                            <Link2 className="h-3.5 w-3.5" />
                                            {copiedPlaylistId === playlist.id
                                                ? t('sharedCopied')
                                                : t('shareView')}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-[11px]"
                                            onClick={() =>
                                                void handleSharePlaylist(playlist.id, 'edit')
                                            }
                                        >
                                            <Link2 className="h-3.5 w-3.5" />
                                            {t('shareEdit')}
                                        </Button>
                                        {playlist.visibility === 'shared' ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-[11px]"
                                                onClick={() => void revokeShare(playlist.id)}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                {t('revokeShare')}
                                            </Button>
                                        ) : null}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 px-2 text-[11px] text-destructive"
                                            aria-label={t('deletePlaylist')}
                                            onClick={() => void handleDeletePlaylist(playlist.id)}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            {t('deletePlaylist')}
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
