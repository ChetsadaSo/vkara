'use client';

import { useCallback } from 'react';
import { Heart, ListPlus, MoveUp, Play } from 'lucide-react';

import { useScopedI18n } from '@/locales/client';
import type { YouTubeVideo } from '@vkara/youtube';
import { usePersonalizationStore } from '@/store/personalizationStore';
import { usePlayerAction } from '@/hooks/use-player-action';
import { useUserDataStore } from '@/store/userDataStore';
import { useYouTubeStore } from '@/store/youtubeStore';
import { getOrCreateDeviceId } from '@/lib/device-id';
import { isRoomHost } from '@/lib/room-permissions';

import { VideoListActionBar } from './video-list-action-bar';
import type { VideoListActionHelpers } from './VideoList';

/** Play/queue row actions for search + browse suggestion lists. */
export function useVideoSearchListActions() {
    const t = useScopedI18n('videoSearch');
    const recordEngagement = usePersonalizationStore((state) => state.recordEngagement);
    const isFavorite = useUserDataStore((state) => state.isFavorite);
    const toggleFavorite = useUserDataStore((state) => state.toggleFavorite);
    const room = useYouTubeStore((state) => state.room);
    const canMoveToTop = isRoomHost(room, getOrCreateDeviceId());
    const { handlePlayVideoNow, handleAddVideoToQueue, handleAddVideoAndMoveToTop } =
        usePlayerAction();

    return useCallback(
        (video: YouTubeVideo, { closeMenu }: VideoListActionHelpers) => (
            <VideoListActionBar
                actions={[
                    {
                        id: 'favorite',
                        label: isFavorite(video.id)
                            ? t('removeFromFavorites')
                            : t('addToFavorites'),
                        buttonText: isFavorite(video.id)
                            ? t('removeFromFavoritesShort')
                            : t('addToFavoritesShort'),
                        icon: (
                            <Heart className={isFavorite(video.id) ? 'fill-current' : undefined} />
                        ),
                        tone: isFavorite(video.id) ? 'success' : 'outline',
                        onClick: () => {
                            closeMenu();
                            void toggleFavorite(video);
                        },
                    },
                    {
                        id: 'play',
                        label: t('playNow'),
                        buttonText: t('playNowShort'),
                        icon: <Play />,
                        tone: 'success',
                        onClick: () => {
                            closeMenu();
                            recordEngagement(video, 'play');
                            handlePlayVideoNow(video);
                        },
                    },
                    {
                        id: 'queue',
                        label: t('addToQueue'),
                        buttonText: t('addToQueueShort'),
                        icon: <ListPlus />,
                        tone: 'outline',
                        className: 'ring-1 ring-inset ring-border/80 dark:ring-border',
                        onClick: () => {
                            closeMenu();
                            recordEngagement(video, 'queue');
                            handleAddVideoToQueue(video);
                        },
                    },
                    ...(canMoveToTop
                        ? [
                              {
                                  id: 'priority',
                                  label: t('addVideoAndMoveToTop'),
                                  buttonText: t('addVideoAndMoveToTopShort'),
                                  icon: <MoveUp />,
                                  tone: 'priority' as const,
                                  onClick: () => {
                                      closeMenu();
                                      recordEngagement(video, 'queue');
                                      handleAddVideoAndMoveToTop(video);
                                  },
                              },
                          ]
                        : []),
                ]}
            />
        ),
        [
            t,
            isFavorite,
            toggleFavorite,
            recordEngagement,
            handlePlayVideoNow,
            handleAddVideoToQueue,
            handleAddVideoAndMoveToTop,
            canMoveToTop,
        ],
    );
}
