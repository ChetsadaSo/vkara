import { describe, expect, it } from 'vitest';

import {
    buildCarMusicQueuePayload,
    buildCarModeMediaArtwork,
    parseCarMusicQueue,
    parseCarMusicStatus,
    resolveCarMusicHlsRecoveryAction,
    resolveCarMusicAudioUrl,
    resolveCarMusicApiUrl,
    resolveCarMusicBrowserApiUrl,
    resolveCarMusicWebRtcUrl,
} from '@/lib/car-mode-music';

describe('car mode music bridge', () => {
    it('uses the room QR image as the media artwork', () => {
        const qrDataUrl = 'data:image/png;base64,room-qr';

        expect(buildCarModeMediaArtwork(qrDataUrl)).toEqual([{ src: qrDataUrl }]);
        expect(buildCarModeMediaArtwork(null)).toEqual([]);
        expect(buildCarModeMediaArtwork(null, qrDataUrl)).toEqual([{ src: qrDataUrl }]);
    });

    it('normalizes the public SureRod status response', () => {
        expect(
            parseCarMusicStatus({
                data: {
                    current: {
                        videoId: 'abc123',
                        title: 'Song',
                        artist: 'Artist',
                        thumbnailUrl: 'https://img.example/song.jpg',
                    },
                    transport: 'hls',
                    audioUrl: 'https://music.example/live/stream.m3u8',
                    webrtcUrl: 'https://rtc.example/room/whep',
                    paused: false,
                    playback: { state: 'playing' },
                },
            }),
        ).toEqual({
            current: {
                videoId: 'abc123',
                title: 'Song',
                artist: 'Artist',
                thumbnailUrl: 'https://img.example/song.jpg',
            },
            streamId: null,
            audioUrl: 'https://music.example/live/stream.m3u8',
            webrtcUrl: 'https://rtc.example/room/whep',
            transport: 'hls',
            paused: false,
            playbackState: 'playing',
        });
    });

    it('drops malformed or non-https stream URLs without throwing', () => {
        expect(
            parseCarMusicStatus({
                data: {
                    current: { videoId: 'abc123' },
                    audioUrl: 'http://insecure.example/live.m3u8',
                    transport: 'unknown',
                },
            }),
        ).toMatchObject({
            current: {
                videoId: 'abc123',
                title: 'abc123',
                artist: 'YouTube',
                thumbnailUrl: null,
            },
            streamId: null,
            audioUrl: null,
            webrtcUrl: null,
            transport: 'hls',
        });
        expect(parseCarMusicStatus({ error: 'offline' })).toBeNull();
    });

    it('normalizes queue items and builds an ordinary YouTube queue payload', () => {
        expect(
            parseCarMusicQueue({
                data: {
                    current: { videoId: 'now', title: 'Now' },
                    queue: [{ videoId: 'next', title: 'Next' }, { title: 'broken' }],
                },
            }),
        ).toEqual({
            current: {
                videoId: 'now',
                title: 'Now',
                artist: 'YouTube',
                thumbnailUrl: null,
            },
            queued: [
                {
                    videoId: 'next',
                    title: 'Next',
                    artist: 'YouTube',
                    thumbnailUrl: null,
                },
            ],
        });

        expect(resolveCarMusicApiUrl('https://music.example///')).toBe('https://music.example');
        expect(resolveCarMusicBrowserApiUrl(undefined)).toBe('/api/music-bridge');
        expect(resolveCarMusicWebRtcUrl('https://rtc.example/room/whep')).toBe(
            'https://rtc.example/room/whep',
        );
        expect(resolveCarMusicWebRtcUrl(null)).toBe('/api/music-bridge/whep');
        expect(
            resolveCarMusicAudioUrl(
                'https://music-vm-agent.surerod.com/live/stream.m3u8',
                '/api/music-bridge',
            ),
        ).toBe('https://music.surerod.com/live/stream.m3u8');
        expect(
            buildCarMusicQueuePayload({
                id: 'abc123',
                title: 'Song',
                duration: 90,
                duration_formatted: '1:30',
                url: 'https://www.youtube.com/watch?v=abc123',
                channels: [{ name: 'Artist', verified: false }],
                thumbnails: [{ url: 'https://img.example/song.jpg' }],
                type: 'video',
                uploadedAt: '',
                views: 0,
            }),
        ).toEqual({
            url: 'https://www.youtube.com/watch?v=abc123',
            title: 'Song',
            artist: 'Artist',
            duration: 90,
            thumbnailUrl: 'https://img.example/song.jpg',
        });
    });

    it('chooses a bounded recovery action for fatal HLS errors', () => {
        expect(resolveCarMusicHlsRecoveryAction({ fatal: false, type: 'networkError' })).toBe(
            'ignore',
        );
        expect(resolveCarMusicHlsRecoveryAction({ fatal: true, type: 'networkError' })).toBe(
            'restartLoad',
        );
        expect(resolveCarMusicHlsRecoveryAction({ fatal: true, type: 'mediaError' })).toBe(
            'recoverMedia',
        );
        expect(resolveCarMusicHlsRecoveryAction({ fatal: true, type: 'otherError' })).toBe(
            'fail',
        );
    });
});
