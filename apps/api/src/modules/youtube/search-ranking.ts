import type { VideoCompact } from 'youtubei';

import type { YoutubeSearchMode } from '@vkara/validators/youtube/http';

import type { RendererMetadataMaps } from './renderer-metadata';

type SearchRankingMetadata = Pick<
    RendererMetadataMaps,
    'verifiedByVideoId' | 'viewCountByVideoId' | 'channelNameByVideoId'
>;

export type SearchRankingContext = {
    query: string;
    mode: YoutubeSearchMode;
    metadata: SearchRankingMetadata;
};

export type YoutubeSearchScore = {
    score: number;
    reasons: string[];
};

const KARAOKE_MARKERS = [
    'karaoke',
    'คาราโอเกะ',
    'ร้องคาราโอเกะ',
] as const;

const INSTRUMENTAL_MARKERS = [
    'instrumental',
    'backing track',
    'ดนตรีล้วน',
    'ไม่มีเสียงร้อง',
    'ดนตรีประกอบ',
] as const;

const LYRICS_MARKERS = ['lyrics', 'lyric', 'เนื้อร้อง', 'เนื้อเพลง'] as const;

const OFFICIAL_MV_MARKERS = ['official mv', 'official music video', 'มิวสิกวิดีโอ'] as const;

const VOCAL_MARKERS = ['official audio', 'official song', 'เพลงเต็ม'] as const;

const NEGATIVE_MARKERS = [
    'live stream',
    'livestream',
    'live',
    'ถ่ายทอดสด',
    'ไลฟ์',
    'shorts',
    'short',
    '#shorts',
    'clip',
    'คลิป',
] as const;

const normalizeText = (value: unknown): string =>
    (typeof value === 'string' ? value : '')
        .normalize('NFKC')
        .toLocaleLowerCase('th')
        .replace(/\s+/gu, ' ')
        .trim();

const tokenize = (value: string): string[] =>
    normalizeText(value)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const containsMarker = (text: string, marker: string): boolean => {
    const normalizedMarker = normalizeText(marker);
    if (/[\u0e00-\u0e7f]/u.test(normalizedMarker)) {
        return text.includes(normalizedMarker);
    }

    const pattern = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedMarker).replace(/ /gu, '\\s+')}(?=$|[^\\p{L}\\p{N}])`,
        'u',
    );
    return pattern.test(text);
};

const hasAnyMarker = (text: string, markers: readonly string[]): boolean =>
    markers.some((marker) => containsMarker(text, marker));

const addMarkerScore = (
    result: YoutubeSearchScore,
    text: string,
    markers: readonly string[],
    score: number,
    reason: string,
): void => {
    if (hasAnyMarker(text, markers)) {
        result.score += score;
        result.reasons.push(reason);
    }
};

const scoreQueryCoverage = (text: string, queryTokens: string[], score: number): number => {
    if (queryTokens.length === 0) {
        return 0;
    }

    const matchingTokens = queryTokens.filter((token) => text.includes(token));
    return Math.round((matchingTokens.length / queryTokens.length) * score);
};

/** Score a candidate for ordering only; this is not a probability or a lyrics claim. */
export function scoreYoutubeSearchItem(
    item: VideoCompact,
    context: SearchRankingContext,
): YoutubeSearchScore {
    const title = normalizeText(item.title);
    const description = normalizeText(item.description);
    const channel = normalizeText(
        item.channel?.name ?? context.metadata.channelNameByVideoId.get(item.id) ?? '',
    );
    const query = normalizeText(context.query);
    const queryTokens = tokenize(query);
    const searchableText = [title, description, channel].filter(Boolean).join(' ');
    const result: YoutubeSearchScore = { score: 0, reasons: [] };

    if (query && title.includes(query)) {
        result.score += 42;
        result.reasons.push('title-phrase');
    }

    const titleCoverage = scoreQueryCoverage(title, queryTokens, 24);
    if (titleCoverage > 0) {
        result.score += titleCoverage;
        result.reasons.push('title-match');
    }

    const channelCoverage = scoreQueryCoverage(channel, queryTokens, 14);
    if (channelCoverage > 0) {
        result.score += channelCoverage;
        result.reasons.push('channel-match');
    }

    const descriptionCoverage = scoreQueryCoverage(description, queryTokens, 5);
    if (descriptionCoverage > 0) {
        result.score += descriptionCoverage;
        result.reasons.push('description-match');
    }

    const viewCount =
        context.metadata.viewCountByVideoId.get(item.id) ?? Math.max(item.viewCount ?? 0, 0);
    if (viewCount > 0) {
        result.score += Math.min(4, Math.floor(Math.log10(viewCount + 1)));
        result.reasons.push('view-count');
    }

    if (context.metadata.verifiedByVideoId.get(item.id) === true) {
        result.score += 2;
        result.reasons.push('verified-channel');
    }

    if (context.mode === 'karaoke') {
        addMarkerScore(result, searchableText, KARAOKE_MARKERS, 18, 'karaoke-marker');
        addMarkerScore(result, searchableText, INSTRUMENTAL_MARKERS, 16, 'instrumental-marker');
        addMarkerScore(result, searchableText, LYRICS_MARKERS, 5, 'lyrics-marker');
        addMarkerScore(result, searchableText, OFFICIAL_MV_MARKERS, 2, 'official-mv-fallback');
    } else {
        // General search is for sing-along party content with the original singer audible.
        // Karaoke/instrumental results remain available, but should not win by default.
        addMarkerScore(result, searchableText, LYRICS_MARKERS, 12, 'lyrics-marker');
        addMarkerScore(result, searchableText, VOCAL_MARKERS, 8, 'vocal-marker');
        addMarkerScore(result, searchableText, OFFICIAL_MV_MARKERS, 6, 'official-mv-marker');
        addMarkerScore(result, searchableText, KARAOKE_MARKERS, -18, 'karaoke-marker');
        addMarkerScore(result, searchableText, INSTRUMENTAL_MARKERS, -22, 'no-vocal-marker');
    }

    if (context.mode === 'karaoke' || context.mode === 'general') {
        if (item.isLive) {
            result.score -= 36;
            result.reasons.push('live');
        }

        if (item.isShort) {
            result.score -= 30;
            result.reasons.push('shorts');
        }

        if (hasAnyMarker(searchableText, NEGATIVE_MARKERS)) {
            result.score -= 18;
            result.reasons.push('negative-marker');
        }

        const duration = item.duration ?? 0;
        if (duration > 0 && duration < 60) {
            result.score -= 12;
            result.reasons.push('short-duration');
        } else if (duration >= 90 && duration <= 600) {
            result.score += 3;
            result.reasons.push('useful-duration');
        }
    }

    return result;
}

/** Stable sort: provider order remains the tie-breaker. */
export function rankYoutubeSearchItems(
    items: VideoCompact[],
    context: SearchRankingContext,
): VideoCompact[] {
    return items
        .map((item, index) => ({ item, index, ...scoreYoutubeSearchItem(item, context) }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(({ item }) => item);
}
