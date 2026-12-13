import type { YouTubeVideo } from '@vkara/youtube';

import { env } from '@/env';

export const DEFAULT_CAR_MUSIC_API_URL = 'https://music.surerod.com';
export const DEFAULT_CAR_MUSIC_BROWSER_API_URL = '/api/music-bridge';
export const DEFAULT_CAR_MUSIC_WEBRTC_BROWSER_URL = '/api/music-bridge/whep';

export type CarMusicTrack = {
    videoId: string;
    title: string;
    artist: string;
    thumbnailUrl: string | null;
};

export type CarMusicStatus = {
    streamId: string | null;
    current: CarMusicTrack | null;
    audioUrl: string | null;
    webrtcUrl: string | null;
    transport: 'hls' | 'webrtc';
    paused: boolean;
    playbackState: string | null;
};

export type CarMusicQueue = {
    current: CarMusicTrack | null;
    queued: CarMusicTrack[];
};

export type CarMusicHlsRecoveryAction = 'ignore' | 'restartLoad' | 'recoverMedia' | 'fail';

export function shouldUseCarMusicWebRtc({
    transport,
    webrtcUrl,
}: Pick<CarMusicStatus, 'transport' | 'webrtcUrl'>): boolean {
    return transport === 'webrtc' && Boolean(webrtcUrl);
}

export function buildCarModeMediaArtwork(
    qrDataUrl: string | null,
    fallbackQrDataUrl: string | null = null,
): Array<{ src: string }> {
    const resolvedQrDataUrl = [qrDataUrl, fallbackQrDataUrl].find((value) =>
        value?.startsWith('data:image/'),
    );
    return resolvedQrDataUrl ? [{ src: resolvedQrDataUrl }] : [];
}

export function isCarModeFastSwitchEnabled(
    configured = env.NEXT_PUBLIC_VKARA_CAR_MODE_FAST_SWITCH,
): boolean {
    return configured?.trim().toLowerCase() !== 'false';
}

/**
 * The browser must not mutate the shared car stream until the user explicitly
 * starts car audio. This keeps merely opening a room from queueing or
 * prewarming songs for every connected phone.
 */
export function shouldPollCarModeMusic(input: {
    enabled: boolean;
    userActivated: boolean;
}): boolean {
    return input.enabled && input.userActivated;
}

export function shouldFastSwitchCarMusic(input: {
    currentVideoId: string | null;
    roomVideoId: string | null;
    paused: boolean;
}): boolean {
    return Boolean(
        !input.paused &&
            input.currentVideoId &&
            input.roomVideoId &&
            input.currentVideoId !== input.roomVideoId,
    );
}

export function getCarModePrewarmVideo(
    playingNow: YouTubeVideo | null,
    videoQueue: YouTubeVideo[],
): YouTubeVideo | null {
    return videoQueue.find((video) => video.id !== playingNow?.id) ?? null;
}

export async function requestCarMusicSkip(
    browserApiUrl: string,
    listenerId: string,
    fetcher: typeof fetch = fetch,
): Promise<boolean> {
    const baseUrl = browserApiUrl.replace(/\/+$/u, '');
    const trimmedListenerId = listenerId.trim();
    if (!baseUrl || !trimmedListenerId) return false;

    try {
        const headers = { 'content-type': 'application/json' };
        const heartbeat = await fetcher(`${baseUrl}/listeners/heartbeat`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ listenerId: trimmedListenerId }),
        });
        if (!heartbeat.ok) return false;

        const vote = await fetcher(`${baseUrl}/votes`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ listenerId: trimmedListenerId, action: 'skip' }),
        });
        if (!vote.ok) return false;

        const payload: unknown = await vote.json();
        if (!isRecord(payload)) return false;
        const data = isRecord(payload.data) ? payload.data : payload;
        return data.passed === true;
    } catch {
        return false;
    }
}

export function resolveCarMusicHlsRecoveryAction(error: {
    fatal?: boolean;
    type?: string;
}): CarMusicHlsRecoveryAction {
    if (!error.fatal) return 'ignore';
    if (error.type === 'networkError') return 'restartLoad';
    if (error.type === 'mediaError') return 'recoverMedia';
    return 'fail';
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function optionalHttpsUrl(value: unknown): string | null {
    const raw = optionalString(value);
    if (!raw) return null;
    try {
        const parsed = new URL(raw);
        return parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
        return null;
    }
}

function parseTrack(value: unknown): CarMusicTrack | null {
    if (!isRecord(value)) return null;
    const videoId = optionalString(value.videoId);
    if (!videoId) return null;

    return {
        videoId,
        title: optionalString(value.title) ?? videoId,
        artist: optionalString(value.artist) ?? 'YouTube',
        thumbnailUrl: optionalHttpsUrl(value.thumbnailUrl),
    };
}

function unwrapData(payload: unknown): Record<string, unknown> | null {
    if (!isRecord(payload) || !isRecord(payload.data)) return null;
    return payload.data;
}

export function resolveCarMusicApiUrl(configured = env.NEXT_PUBLIC_VKARA_CAR_MUSIC_API_URL): string {
    const candidate = configured?.trim() || DEFAULT_CAR_MUSIC_API_URL;
    return candidate.replace(/\/+$/, '');
}

export function resolveCarMusicBrowserApiUrl(
    configured = env.NEXT_PUBLIC_VKARA_CAR_MUSIC_API_URL,
): string {
    return configured?.trim()
        ? resolveCarMusicApiUrl(configured)
        : DEFAULT_CAR_MUSIC_BROWSER_API_URL;
}

export function resolveCarMusicWebRtcUrl(configured: string | null): string | null {
    const direct = optionalHttpsUrl(configured);
    return direct ?? DEFAULT_CAR_MUSIC_WEBRTC_BROWSER_URL;
}

/**
 * The public status endpoint reports the private VM origin for the HLS stream.
 * SureRod exposes the same stream through a CORS-safe public proxy, so browser
 * clients must use that proxy instead of leaking a private agent URL into HLS.js.
 */
export function resolveCarMusicAudioUrl(
    audioUrl: string | null,
    apiBase = resolveCarMusicApiUrl(),
): string | null {
    if (!audioUrl) return null;
    try {
        const parsed = new URL(audioUrl);
        if (
            parsed.hostname === 'music-vm-agent.surerod.com' &&
            parsed.pathname === '/live/stream.m3u8'
        ) {
            const streamBase = apiBase.startsWith('/')
                ? DEFAULT_CAR_MUSIC_API_URL
                : apiBase;
            return `${streamBase}/live/stream.m3u8`;
        }
        return audioUrl;
    } catch {
        return null;
    }
}

export function buildCarMusicQueuePayload(video: YouTubeVideo) {
    return {
        url: video.url || `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
        title: video.title,
        artist: video.channels?.[0]?.name ?? 'YouTube',
        duration: video.duration > 0 ? video.duration : undefined,
        thumbnailUrl: video.thumbnails?.at(-1)?.url,
    };
}

export function parseCarMusicStatus(payload: unknown): CarMusicStatus | null {
    const data = unwrapData(payload);
    if (!data) return null;

    const transport = data.transport === 'webrtc' ? 'webrtc' : 'hls';
    const playback = isRecord(data.playback) ? data.playback : null;

    return {
        streamId: optionalString(data.streamId),
        current: parseTrack(data.current),
        audioUrl: optionalHttpsUrl(data.audioUrl),
        webrtcUrl: optionalHttpsUrl(data.webrtcUrl),
        transport,
        paused: data.paused === true,
        playbackState: optionalString(playback?.state),
    };
}

export function parseCarMusicQueue(payload: unknown): CarMusicQueue | null {
    const data = unwrapData(payload);
    if (!data) return null;

    const queued = Array.isArray(data.queue)
        ? data.queue.map(parseTrack).filter((track): track is CarMusicTrack => track !== null)
        : [];

    return {
        current: parseTrack(data.current),
        queued,
    };
}
