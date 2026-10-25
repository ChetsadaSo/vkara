import { describe, expect, it } from 'vitest';

import {
    fromUserDataVideo,
    toUserDataVideo,
    type UserDataVideo,
} from '@/services/user-data-api';

const video = {
    id: 'abc123',
    duration: 215,
    duration_formatted: '3:35',
    title: 'เพลงรัก Official Audio',
    type: 'video',
    uploadedAt: 'today',
    url: 'https://www.youtube.com/watch?v=abc123',
    views: 123,
    channels: [{ name: 'Singer', verified: true }],
    thumbnails: [{ url: 'https://img.test/abc123.jpg', width: 480, height: 360 }],
} as const;

describe('user data video mapping', () => {
    it('stores only the metadata needed for guest data', () => {
        expect(toUserDataVideo(video)).toEqual({
            videoId: 'abc123',
            provider: 'youtube',
            title: 'เพลงรัก Official Audio',
            channelName: 'Singer',
            thumbnailUrl: 'https://img.test/abc123.jpg',
            durationSeconds: 215,
        });
    });

    it('rehydrates saved metadata into a playable YouTube video shape', () => {
        const saved: UserDataVideo = toUserDataVideo(video);
        expect(fromUserDataVideo(saved)).toMatchObject({
            id: 'abc123',
            title: 'เพลงรัก Official Audio',
            duration: 215,
            url: 'https://www.youtube.com/watch?v=abc123',
            channels: [{ name: 'Singer', verified: false }],
        });
    });
});
