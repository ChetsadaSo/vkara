import type { YoutubeSearchMode } from '@vkara/validators/youtube/http';

const KARAOKE_MARKERS = ['karaoke', 'คาราโอเกะ'] as const;

const normalizeQuery = (query: string): string =>
    query.normalize('NFKC').toLocaleLowerCase('th').replace(/\s+/gu, ' ').trim();

const containsMarker = (query: string, marker: string): boolean =>
    normalizeQuery(query).includes(normalizeQuery(marker));

/** Resolve the explicit mode, while keeping old marker-prefixed clients working. */
export function resolveYoutubeSearchMode(
    mode: YoutubeSearchMode | undefined,
    query: string,
): YoutubeSearchMode {
    if (mode) {
        return mode;
    }

    return KARAOKE_MARKERS.some((marker) => containsMarker(query, marker))
        ? 'karaoke'
        : 'general';
}

/** Build one upstream query; pagination must keep using the provider's opaque token. */
export function buildYoutubeSearchQuery(query: string, mode: YoutubeSearchMode): string {
    const trimmed = query.normalize('NFKC').trim();
    if (!trimmed || mode === 'general') {
        return trimmed;
    }

    const missingMarkers = KARAOKE_MARKERS.filter((marker) => !containsMarker(trimmed, marker));
    return [trimmed, ...missingMarkers].join(' ');
}
