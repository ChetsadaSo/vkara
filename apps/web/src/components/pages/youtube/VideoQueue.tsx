'use client';

import { useCallback, useMemo } from 'react';
import { Trash2, MoveUp, Shuffle, ListMusic, Search, ListVideo } from 'lucide-react';

import { useScopedI18n } from '@/locales/client';
import type { QueueMode } from '@vkara/room';
import type { YouTubeVideo } from '@vkara/youtube';
import { useYouTubeStore } from '@/store/youtubeStore';
import { usePlayerAction } from '@/hooks/use-player-action';
import { getOrCreateDeviceId } from '@/lib/device-id';

import { CuratedPlaylistsPanel } from '@/components/curated-playlists/curated-playlists-panel';
import { TooltipButton } from '@/components/tooltip-button';
import { isTikTokProviderActive } from '@/lib/video-provider';
import { useCuratedStore } from '@/store/curatedStore';
import { VideoList, type VideoListActionHelpers } from './VideoList';
import { VideoListActionBar } from './video-list-action-bar';
import { VideoListToolbar } from './video-list-toolbar';
import { VideoListEmptyState } from './video-list-empty-state';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

export function VideoQueue() {
    const { room, setCurrentTab } = useYouTubeStore();
    const {
        handleRemoveVideoFromQueue,
        handleMoveVideoToTop,
        handleSetQueueMode,
        handleShuffleQueue,
        handleClearQueue,
    } = usePlayerAction();
    const t = useScopedI18n('videoQueue');
    const setImportPlaylistPanelOpen = useCuratedStore((state) => state.setImportPlaylistPanelOpen);
    const hideYoutubeOnlyActions = isTikTokProviderActive();
    const myDeviceId = getOrCreateDeviceId();
    const isHost = useMemo(
        () =>
            Boolean(
                room &&
                myDeviceId &&
                (room.hostDeviceId === myDeviceId ||
                    room.participants?.[myDeviceId]?.role === 'host'),
            ),
        [room, myDeviceId],
    );

    const renderActions = useCallback(
        (video: YouTubeVideo, { closeMenu }: VideoListActionHelpers) => (
            <VideoListActionBar
                actions={[
                    ...(isHost
                        ? [
                              {
                                  id: 'priority',
                                  label: t('moveToTop'),
                                  buttonText: t('moveToTopShort'),
                                  icon: <MoveUp />,
                                  tone: 'priority' as const,
                                  onClick: () => {
                                      closeMenu();
                                      handleMoveVideoToTop(video);
                                  },
                              },
                          ]
                        : []),
                    {
                        id: 'remove',
                        label: t('remove'),
                        buttonText: t('remove'),
                        icon: <Trash2 />,
                        tone: 'destructive',
                        onClick: () => {
                            closeMenu();
                            handleRemoveVideoFromQueue(video);
                        },
                    },
                ]}
            />
        ),
        [isHost, t, handleMoveVideoToTop, handleRemoveVideoFromQueue],
    );

    return (
        <div className="flex h-full min-h-0 flex-col">
            <VideoListToolbar
                leading={
                    <>
                        {isHost ? (
                            <Select
                                value={room?.queueMode ?? 'fifo'}
                                onValueChange={(value) => handleSetQueueMode(value as QueueMode)}
                            >
                                <SelectTrigger
                                    className="h-9 w-[8.5rem]"
                                    aria-label={t('queueMode')}
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="fifo">{t('fifo')}</SelectItem>
                                    <SelectItem value="fair">{t('fair')}</SelectItem>
                                </SelectContent>
                            </Select>
                        ) : null}
                        {!hideYoutubeOnlyActions ? (
                            <TooltipButton
                                tooltipContent={t('importPlaylistDescription')}
                                buttonText={t('importPlaylist')}
                                icon={<ListMusic />}
                                onConfirm={() => setImportPlaylistPanelOpen(true)}
                            />
                        ) : null}
                        {isHost && (room?.videoQueue?.length || 0) > 2 ? (
                            <TooltipButton
                                tooltipContent={t('shuffle')}
                                buttonText={t('shuffle')}
                                icon={<Shuffle />}
                                onConfirm={handleShuffleQueue}
                            />
                        ) : null}
                    </>
                }
                trailing={
                    isHost && (room?.videoQueue?.length || 0) > 0 ? (
                        <TooltipButton
                            tooltipContent={t('clearQueue')}
                            buttonText={t('clearQueue')}
                            icon={<Trash2 />}
                            onConfirm={handleClearQueue}
                            confirmMode
                            confirmContent={t('clearQueueConfirm')}
                            variant="destructive"
                        />
                    ) : null
                }
            />
            <VideoList
                videos={room?.videoQueue || []}
                emptyState={
                    <div className="flex w-full flex-col items-center">
                        <VideoListEmptyState
                            icon={<ListVideo className="h-7 w-7 text-muted-foreground" />}
                            title={t('noVideos')}
                            description={t('noVideosHint')}
                            actions={[
                                {
                                    label: t('searchCta'),
                                    icon: <Search />,
                                    onClick: () => setCurrentTab('search'),
                                },
                            ]}
                            className="flex-none"
                        />
                        {!hideYoutubeOnlyActions ? (
                            <CuratedPlaylistsPanel variant="compact" showHeading />
                        ) : null}
                    </div>
                }
                renderActions={renderActions}
            />
        </div>
    );
}
