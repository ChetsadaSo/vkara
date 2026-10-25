import { describe, expect, test } from 'vitest';

import { recordSearch, recordVideoEngagement } from '../src/profile';
import { rankVideos } from '../src/rank-videos';
import type { PersonalizableVideo, PersonalizationProfile } from '../src/types';

const baseVideo = (id: string, title: string, channel: string): PersonalizableVideo => ({
    id,
    title,
    channels: [{ name: channel, verified: false }],
});

describe('rankVideos', () => {
    test('boosts videos from top channels while preserving stable order on ties', () => {
        const profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: { 'duc manh melody': 6 },
            recentVideos: [baseVideo('a', 'Stream A', 'Đức Mạnh Melody')],
        };

        const videos = [
            baseVideo('1', 'Other video', 'Random Channel'),
            baseVideo('2', 'LCK co-stream', 'Đức Mạnh Melody'),
            baseVideo('3', 'Another random', 'Other'),
        ];

        const ranked = rankVideos(videos, profile, { query: 'lck', isKaraoke: false });

        expect(ranked[0]?.id).toBe('2');
        expect(ranked[1]?.id).toBe('1');
        expect(ranked[2]?.id).toBe('3');
    });

    test('boosts karaoke-like titles when karaoke mode is on', () => {
        let profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: {},
            recentVideos: [],
        };

        profile = recordSearch(profile, 'son tung', true);

        const videos = [
            baseVideo('1', 'Official MV', 'Channel A'),
            baseVideo('2', 'Son Tung karaoke beat', 'Channel B'),
        ];

        const ranked = rankVideos(videos, profile, { query: 'son tung', isKaraoke: true });

        expect(ranked[0]?.id).toBe('2');
    });

    test('keeps vocal results ahead of learned karaoke preferences in general mode', () => {
        const karaoke = baseVideo(
            'karaoke',
            'คาราโอเกะ ใจสั่งมา (Jai-Sung-Mah) - LOSO [ Original Karaoke ]',
            'GMM Karaoke',
        );
        const sung = baseVideo(
            'sung',
            'ใจสั่งมา - LOSO【เกิดทัน Lyrics Audio 】',
            'GMM GRAMMY OFFICIAL',
        );
        const profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: { 'gmm karaoke': 6 },
            recentVideos: [karaoke],
        };

        expect(
            rankVideos([karaoke, sung], profile, {
                query: 'ใจสั่งมา LOSO',
                isKaraoke: false,
            })[0]?.id,
        ).toBe('sung');
    });

    test('prefers a previously selected exact version without overriding a strong title match', () => {
        const selected = baseVideo('selected', 'เพลง karaoke', 'Channel A');
        const candidate = baseVideo('candidate', 'เพลง karaoke', 'Channel B');
        let profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: {},
            recentVideos: [],
        };

        profile = recordVideoEngagement(profile, selected, 'queue');

        expect(
            rankVideos([candidate, selected], profile, {
                query: 'เพลง',
                isKaraoke: true,
            })[0]?.id,
        ).toBe('selected');

        const unrelatedSelected = baseVideo('unrelated', 'คนละเพลง', 'Channel B');
        profile = recordVideoEngagement(profile, unrelatedSelected, 'play');

        expect(
            rankVideos([unrelatedSelected, candidate], profile, {
                query: 'เพลง karaoke',
                isKaraoke: true,
            })[0]?.id,
        ).toBe('candidate');
    });

    test('records engagement and increases channel affinity score', () => {
        let profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: {},
            recentVideos: [],
        };

        profile = recordVideoEngagement(
            profile,
            baseVideo('v1', 'Title', 'Favorite Channel'),
            'play',
        );

        expect(profile.channelScores['favorite channel']).toBe(3);
        expect(profile.recentVideos[0]?.id).toBe('v1');
    });

    test('returns empty array for empty input', () => {
        const profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: {},
            recentVideos: [],
        };
        expect(rankVideos([], profile, { query: 'x', isKaraoke: false })).toEqual([]);
    });

    test('preserves stable order when scores tie', () => {
        const profile: PersonalizationProfile = {
            searchHistory: [],
            channelScores: {},
            recentVideos: [],
        };
        const videos = [baseVideo('1', 'First', 'Ch'), baseVideo('2', 'Second', 'Ch')];
        const ranked = rankVideos(videos, profile, { query: 'unrelated', isKaraoke: false });
        expect(ranked.map((v) => v.id)).toEqual(['1', '2']);
    });
});
