import { describe, expect, it } from 'vitest';

import {
    DEFAULT_SINGING_SCORE_MAX_DURATION_MS,
    DEFAULT_SINGING_SCORE_MAX_NOTES,
    getSingingScoreConfig,
    isSingingScoreEnabled,
} from '../src/singing-score';

describe('singing score config', () => {
    it('is disabled and safe by default', () => {
        expect(isSingingScoreEnabled({})).toBe(false);
        expect(getSingingScoreConfig({})).toEqual({
            enabled: false,
            catalogPath: undefined,
            maxNotes: DEFAULT_SINGING_SCORE_MAX_NOTES,
            maxDurationMs: DEFAULT_SINGING_SCORE_MAX_DURATION_MS,
        });
    });

    it('accepts an absolute catalog path and bounded values', () => {
        expect(
            getSingingScoreConfig({
                VKARA_SINGING_SCORE: 'yes',
                VKARA_SINGING_REFERENCE_CATALOG_PATH: '/private/melodies.json',
                VKARA_SINGING_MAX_REFERENCE_NOTES: '42',
                VKARA_SINGING_MAX_REFERENCE_DURATION_MS: '600000',
            }),
        ).toEqual({
            enabled: true,
            catalogPath: '/private/melodies.json',
            maxNotes: 42,
            maxDurationMs: 600_000,
        });
    });

    it('rejects unsafe path and non-positive limits back to safe defaults', () => {
        expect(
            getSingingScoreConfig({
                VKARA_SINGING_REFERENCE_CATALOG_PATH: 'relative.json',
                VKARA_SINGING_MAX_REFERENCE_NOTES: '0',
                VKARA_SINGING_MAX_REFERENCE_DURATION_MS: '-1',
            }),
        ).toEqual({
            enabled: false,
            catalogPath: undefined,
            maxNotes: DEFAULT_SINGING_SCORE_MAX_NOTES,
            maxDurationMs: DEFAULT_SINGING_SCORE_MAX_DURATION_MS,
        });
    });
});
