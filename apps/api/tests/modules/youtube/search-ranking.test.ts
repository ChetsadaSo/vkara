import { BaseChannel, VideoCompact, type Client } from 'youtubei';
import { describe, expect, it } from 'vitest';

import type { RendererMetadataMaps } from '@/modules/youtube/renderer-metadata';
import {
    rankYoutubeSearchItems,
    scoreYoutubeSearchItem,
} from '@/modules/youtube/search-ranking';

const client = {} as Client;

const emptyMetadata = (): RendererMetadataMaps => ({
    verifiedByVideoId: new Map(),
    viewCountByVideoId: new Map(),
    channelNameByVideoId: new Map(),
});

function video(
    id: string,
    title: string,
    options: Partial<VideoCompact> = {},
): VideoCompact {
    return new VideoCompact({
        client,
        id,
        title,
        description: '',
        duration: 240,
        isLive: false,
        isShort: false,
        viewCount: 1000,
        channel: new BaseChannel({ client, name: 'Generic Channel' }),
        ...options,
    });
}

const context = (query: string, metadata = emptyMetadata()) => ({
    query,
    mode: 'karaoke' as const,
    metadata,
});

const generalContext = (query: string, metadata = emptyMetadata()) => ({
    query,
    mode: 'general' as const,
    metadata,
});

describe('rankYoutubeSearchItems', () => {
    it('prefers sung lyrics or official-audio results over karaoke tracks by default', () => {
        const karaoke = video('karaoke', 'เพลงรัก คาราโอเกะ');
        const sung = video('sung', 'เพลงรัก เนื้อเพลง Official Audio');

        expect(
            rankYoutubeSearchItems([karaoke, sung], generalContext('เพลงรัก')).map(
                (item) => item.id,
            ),
        ).toEqual(['sung', 'karaoke']);
    });

    it('penalizes instrumental and no-vocal results in general mode', () => {
        const instrumental = video('instrumental', 'เพลงรัก instrumental backing track');
        const sung = video('sung', 'เพลงรัก Official Music Video');

        expect(scoreYoutubeSearchItem(sung, generalContext('เพลงรัก')).score).toBeGreaterThan(
            scoreYoutubeSearchItem(instrumental, generalContext('เพลงรัก')).score,
        );
    });

    it('puts an exact Thai song title and karaoke marker above an unrelated row', () => {
        const items = [
            video('unrelated', 'เพลงอื่น Official MV'),
            video('thai-karaoke', 'เพลงรัก คาราโอเกะ เนื้อร้อง'),
        ];

        expect(rankYoutubeSearchItems(items, context('เพลงรัก')).map((item) => item.id)).toEqual([
            'thai-karaoke',
            'unrelated',
        ]);
    });

    it('recognizes karaoke, instrumental, backing track, and Thai backing markers', () => {
        const fallback = video('official', 'เพลง Official MV');
        const candidates = [
            video('karaoke', 'เพลง karaoke'),
            video('instrumental', 'เพลง instrumental'),
            video('backing', 'เพลง backing track'),
            video('thai-instrumental', 'เพลง ดนตรีล้วน ไม่มีเสียงร้อง'),
        ];

        const fallbackScore = scoreYoutubeSearchItem(fallback, context('เพลง')).score;
        for (const candidate of candidates) {
            expect(scoreYoutubeSearchItem(candidate, context('เพลง')).score).toBeGreaterThan(
                fallbackScore,
            );
        }
    });

    it('uses matching channel and renderer metadata when compact channel data is missing', () => {
        const metadata = emptyMetadata();
        metadata.channelNameByVideoId.set('artist-channel', 'Artist Channel');
        const matching = video('artist-channel', 'เพลง', { channel: undefined });
        const unrelated = video('other-channel', 'เพลง', { channel: undefined });

        expect(
            scoreYoutubeSearchItem(matching, context('Artist เพลง', metadata)).score,
        ).toBeGreaterThan(scoreYoutubeSearchItem(unrelated, context('Artist เพลง', metadata)).score);
    });

    it('penalizes live, Shorts, explicit short markers, and very short clips', () => {
        const normal = video('normal', 'เพลง karaoke');
        const live = video('live', 'เพลง karaoke live', { isLive: true });
        const short = video('short', 'เพลง karaoke #shorts', { isShort: true });
        const clip = video('clip', 'เพลง karaoke clip', { duration: 30 });
        const normalScore = scoreYoutubeSearchItem(normal, context('เพลง')).score;

        expect(scoreYoutubeSearchItem(live, context('เพลง')).score).toBeLessThan(normalScore);
        expect(scoreYoutubeSearchItem(short, context('เพลง')).score).toBeLessThan(normalScore);
        expect(scoreYoutubeSearchItem(clip, context('เพลง')).score).toBeLessThan(normalScore);
    });

    it('does not treat live as a marker inside an unrelated Latin word', () => {
        const ordinary = video('ordinary', 'เพลง Singer karaoke');
        const artistNamedOliver = video('oliver', 'เพลง Oliver karaoke');

        expect(
            scoreYoutubeSearchItem(artistNamedOliver, context('เพลง')).score,
        ).toBe(scoreYoutubeSearchItem(ordinary, context('เพลง')).score);
    });

    it('keeps an Official MV as a valid lower-scored fallback', () => {
        const official = video('official', 'เพลง Official MV');
        const ranked = rankYoutubeSearchItems([official], context('เพลง'));

        expect(ranked.map((item) => item.id)).toEqual(['official']);
        expect(scoreYoutubeSearchItem(official, context('เพลง')).score).toBeGreaterThan(0);
    });

    it('uses capped views, useful duration, and verified metadata as secondary signals', () => {
        const metadata = emptyMetadata();
        metadata.viewCountByVideoId.set('strong', 10_000_000);
        metadata.verifiedByVideoId.set('strong', true);
        const strong = video('strong', 'เพลง', { duration: 240, viewCount: 1 });
        const weak = video('weak', 'เพลง', { duration: 30, viewCount: 1 });
        const titleMatch = video('title-match', 'เพลงรัก คาราโอเกะ', { viewCount: 0 });

        expect(scoreYoutubeSearchItem(strong, context('เพลง', metadata)).score).toBeGreaterThan(
            scoreYoutubeSearchItem(weak, context('เพลง', metadata)).score,
        );
        expect(scoreYoutubeSearchItem(titleMatch, context('เพลงรัก', metadata)).score).toBeGreaterThan(
            scoreYoutubeSearchItem(strong, context('เพลงรัก', metadata)).score,
        );
    });

    it('preserves input order for equal scores and tolerates missing metadata', () => {
        const items = [
            video('first', 'Unrelated A', { channel: undefined, description: undefined }),
            video('second', 'Unrelated B', { channel: undefined, description: undefined }),
        ];

        expect(rankYoutubeSearchItems(items, context('missing'))).toEqual(items);
    });

    it('reports karaoke markers without claiming lyrics are verified', () => {
        const result = scoreYoutubeSearchItem(
            video('marked', 'เพลง คาราโอเกะ เนื้อร้อง'),
            context('เพลง'),
        );

        expect(result.reasons).toEqual(expect.arrayContaining(['karaoke-marker', 'lyrics-marker']));
        expect(result.reasons).not.toContain('lyrics-verified');
    });
});
