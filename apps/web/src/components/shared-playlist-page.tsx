'use client';

import Link from 'next/link';
import { ArrowLeft, ListMusic, ListPlus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useCurrentLocale, useScopedI18n } from '@/locales/client';
import { buildLocalePrefixedPath } from '@/lib/locale-path';
import { fetchSharedPlaylist, type UserDataPlaylistDetail } from '@/services/user-data-api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { usePlayerAction } from '@/hooks/use-player-action';
import { fromUserDataVideo } from '@/services/user-data-api';

type SharedPlaylistPageProps = {
    token: string;
};

export function SharedPlaylistPage({ token }: SharedPlaylistPageProps) {
    const t = useScopedI18n('sharedPlaylist');
    const locale = useCurrentLocale();
    const [playlist, setPlaylist] = useState<UserDataPlaylistDetail | null>(null);
    const [permission, setPermission] = useState<'view' | 'edit'>('view');
    const [queueing, setQueueing] = useState(false);
    const [queueResult, setQueueResult] = useState<string | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const { handleAddVideoToQueue } = usePlayerAction();
    const homePath = buildLocalePrefixedPath('/', locale);

    useEffect(() => {
        let cancelled = false;

        setStatus('loading');
        setPlaylist(null);
        void fetchSharedPlaylist(token)
            .then((response) => {
                if (cancelled) return;
                setPlaylist(response.playlist);
                setPermission(response.permission);
                setStatus('ready');
                if (typeof window !== 'undefined') {
                    window.history.replaceState(
                        window.history.state,
                        '',
                        buildLocalePrefixedPath('/shared-playlists', locale),
                    );
                }
            })
            .catch(() => {
                if (!cancelled) setStatus('error');
            });

        return () => {
            cancelled = true;
        };
    }, [locale, token]);

    const handleQueueAll = async () => {
        if (!playlist || queueing) return;
        setQueueing(true);
        setQueueResult(null);
        const results = await Promise.all(
            playlist.items.map((item) => handleAddVideoToQueue(fromUserDataVideo(item))),
        );
        setQueueResult(`${results.filter(Boolean).length}/${results.length}`);
        setQueueing(false);
    };

    return (
        <main className="min-h-screen bg-background px-page-gutter py-10">
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
                <Button asChild variant="ghost" size="sm" className="w-fit">
                    <Link href={homePath}>
                        <ArrowLeft data-icon="inline-start" aria-hidden="true" />
                        {t('backToApp')}
                    </Link>
                </Button>

                {status === 'loading' ? (
                    <Card>
                        <CardHeader className="gap-3">
                            <Skeleton className="h-6 w-2/3" />
                            <Skeleton className="h-4 w-1/2" />
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                            {Array.from({ length: 4 }, (_, index) => (
                                <Skeleton key={index} className="h-12 w-full" />
                            ))}
                        </CardContent>
                    </Card>
                ) : status === 'error' || !playlist ? (
                    <Card>
                        <CardHeader>
                            <CardTitle>{t('title')}</CardTitle>
                            <CardDescription>{t('loadError')}</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button asChild>
                                <Link href={homePath}>{t('openApp')}</Link>
                            </Button>
                        </CardContent>
                    </Card>
                ) : (
                    <Card>
                        <CardHeader>
                            <div className="flex items-start gap-3">
                                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <ListMusic aria-hidden="true" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <CardTitle className="truncate">{playlist.name}</CardTitle>
                                    <CardDescription className="mt-2">
                                        {playlist.description || t('description')}
                                    </CardDescription>
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {t('itemCount', { count: playlist.items.length })}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {permission === 'edit'
                                            ? t('permissionEdit')
                                            : t('permissionView')}
                                    </p>
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => void handleQueueAll()}
                                    disabled={queueing || playlist.items.length === 0}
                                >
                                    <ListPlus data-icon="inline-start" aria-hidden="true" />
                                    {queueing ? '…' : t('queueAll')}
                                </Button>
                                {queueResult ? (
                                    <span className="text-xs text-muted-foreground">{queueResult}</span>
                                ) : null}
                            </div>
                            {playlist.items.length === 0 ? (
                                <p className="text-sm text-muted-foreground">{t('noItems')}</p>
                            ) : (
                                <ol className="flex flex-col gap-2" aria-label={playlist.name}>
                                    {playlist.items.map((item) => (
                                        <li
                                            key={`${item.videoId}-${item.position}`}
                                            className="flex min-w-0 items-center gap-3 rounded-lg border bg-background/50 px-3 py-2.5"
                                        >
                                            <span className="w-6 shrink-0 text-center text-xs text-muted-foreground">
                                                {item.position + 1}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium" title={item.title}>
                                                    {item.title}
                                                </p>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {item.channelName || t('unknownChannel')}
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </CardContent>
                    </Card>
                )}
            </div>
        </main>
    );
}
