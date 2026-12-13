import { describe, expect, it } from 'vitest';
import type { YouTubeVideo } from '@vkara/youtube';

import {
    buildCarMusicQueuePayload,
    buildCarModeMediaArtwork,
    getCarModePrewarmVideo,
    isCarModeFastSwitchEnabled,
    parseCarMusicQueue,
    parseCarMusicStatus,
    requestCarMusicSkip,
    resolveCarMusicHlsRecoveryAction,
    resolveCarMusicAudioUrl,
    resolveCarMusicApiUrl,
    resolveCarMusicBrowserApiUrl,
    shouldUseCarMusicWebRtc,
    resolveCarMusicWebRtcUrl,
    shouldPollCarModeMusic,
    shouldFastSwitchCarMusic,
} from '@/lib/car-mode-music';

describe('car mode music bridge', () => {
    it('does not poll or mutate the car stream before the user opts in', () => {
        expect(shouldPollCarModeMusic({ enabled: true, userActivated: false })).toBe(false);
        expect(shouldPollCarModeMusic({ enabled: true, userActivated: true })).toBe(true);
        expect(shouldPollCarModeMusic({ enabled: false, userActivated: true })).toBe(false);
    });

    it('uses the room QR image as the media artwork', () => {
        const qrDataUrl = 'data:image/png;base64,room-qr';

        expect(buildCarModeMediaArtwork(qrDataUrl)).toEqual([{ src: qrDataUrl }]);
        expect(buildCarModeMediaArtwork(null)).toEqual([]);
        expect(buildCarModeMediaArtwork(null, qrDataUrl)).toEqual([{ src: qrDataUrl }]);
    });

    it('enables fast-switch by default and supports a public opt-out flag', () => {
        expect(isCarModeFastSwitchEnabled()).toBe(true);
        expect(isCarModeFastSwitchEnabled('true')).toBe(true);
        expect(isCarModeFastSwitchEnabled('false')).toBe(false);
        expect(isCarModeFastSwitchEnabled('FALSE')).toBe(false);
    });

    it('only fast-switches an active bridge track that differs from the room track', () => {
        expect(
            shouldFastSwitchCarMusic({
                currentVideoId: 'bridge-song',
                roomVideoId: 'room-song',
                paused: false,
            }),
        ).toBe(true);
        expect(
            shouldFastSwitchCarMusic({
                currentVideoId: 'room-song',
                roomVideoId: 'room-song',
                paused: false,
            }),
        ).toBe(false);
        expect(
            shouldFastSwitchCarMusic({
                currentVideoId: 'bridge-song',
                roomVideoId: 'room-song',
                paused: true,
            }),
        ).toBe(false);
        expect(
            shouldFastSwitchCarMusic({
                currentVideoId: null,
                roomVideoId: 'room-song',
                paused: false,
            }),
        ).toBe(false);
    });

    it('selects the first queued room video that is not currently playing', () => {
        const playing = { id: 'playing' } as YouTubeVideo;
        const next = { id: 'next' } as YouTubeVideo;

        expect(getCarModePrewarmVideo(playing, [next])).toBe(next);
        expect(getCarModePrewarmVideo(playing, [])).toBeNull();
    });

    it('heartbeats before casting a skip vote', async () => {
        const calls: { url: string; body: string }[] = [];
        const fetcher: typeof fetch = async (input, init) => {
            calls.push({ url: String(input), body: String(init?.body ?? '') });
            return new Response(JSON.stringify({ data: { passed: true } }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            });
        };

        await expect(
            requestCarMusicSkip('/api/music-bridge', 'device-1', fetcher),
        ).resolves.toBe(true);
        expect(calls).toEqual([
            {
                url: '/api/music-bridge/listeners/heartbeat',
                body: JSON.stringify({ listenerId: 'device-1' }),
            },
            {
                url: '/api/music-bridge/votes',
                body: JSON.stringify({ listenerId: 'device-1', action: 'skip' }),
            },
        ]);
    });

    it('returns false when the skip vote is rejected', async () => {
        let callCount = 0;
        const fetcher: typeof fetch = async () => {
            callCount += 1;
            return new Response(JSON.stringify({ error: 'music_listener_inactive' }), {
                status: callCount === 1 ? 200 : 409,
                headers: { 'content-type': 'application/json' },
            });
        };

        await expect(
            requestCarMusicSkip('/api/music-bridge', 'device-1', fetcher),
        ).resolves.toBe(false);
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

    it('does not fall back to WHEP when SureRod advertises HLS', () => {
        expect(
            shouldUseCarMusicWebRtc({
                transport: 'hls',
                webrtcUrl: null,
            }),
        ).toBe(false);
        expect(
            shouldUseCarMusicWebRtc({
                transport: 'webrtc',
                webrtcUrl: 'https://rtc.example/room/whep',
            }),
        ).toBe(true);
    });
});
