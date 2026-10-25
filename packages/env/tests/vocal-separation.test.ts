import { describe, expect, it } from 'vitest';

import {
    DEFAULT_VOCAL_JOB_TTL_SECONDS,
    DEFAULT_VOCAL_MAX_ACTIVE_JOBS,
    DEFAULT_VOCAL_MAX_STORAGE_BYTES,
    DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
    getVocalSeparationConfig,
    isVocalSeparationEnabled,
} from '../src/vocal-separation';

describe('vocal separation config', () => {
    it('is disabled and bounded by safe defaults', () => {
        expect(isVocalSeparationEnabled({})).toBe(false);
        expect(getVocalSeparationConfig({})).toEqual({
            enabled: false,
            maxUploadBytes: DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
            jobTtlSeconds: DEFAULT_VOCAL_JOB_TTL_SECONDS,
            maxActiveJobs: DEFAULT_VOCAL_MAX_ACTIVE_JOBS,
            maxStorageBytes: DEFAULT_VOCAL_MAX_STORAGE_BYTES,
            storageDir: '/data/vkara-vocal',
        });
    });

    it('accepts explicit values without allowing unsafe zero or negative limits', () => {
        expect(
            getVocalSeparationConfig({
                VKARA_VOCAL_SEPARATION: 'yes',
                VKARA_VOCAL_MAX_UPLOAD_BYTES: '52428800',
                VKARA_VOCAL_JOB_TTL_SECONDS: '7200',
                VKARA_VOCAL_MAX_ACTIVE_JOBS: '3',
                VKARA_VOCAL_MAX_STORAGE_BYTES: '209715200',
                VKARA_VOCAL_STORAGE_DIR: '/private/audio',
            }),
        ).toEqual({
            enabled: true,
            maxUploadBytes: 52_428_800,
            jobTtlSeconds: 7_200,
            maxActiveJobs: 3,
            maxStorageBytes: 209_715_200,
            storageDir: '/private/audio',
        });

        expect(
            getVocalSeparationConfig({
                VKARA_VOCAL_MAX_UPLOAD_BYTES: '0',
                VKARA_VOCAL_JOB_TTL_SECONDS: '-1',
                VKARA_VOCAL_MAX_ACTIVE_JOBS: 'nope',
                VKARA_VOCAL_MAX_STORAGE_BYTES: '0',
                VKARA_VOCAL_STORAGE_DIR: 'relative',
            }),
        ).toMatchObject({
            maxUploadBytes: DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
            jobTtlSeconds: DEFAULT_VOCAL_JOB_TTL_SECONDS,
            maxActiveJobs: DEFAULT_VOCAL_MAX_ACTIVE_JOBS,
            maxStorageBytes: DEFAULT_VOCAL_MAX_STORAGE_BYTES,
            storageDir: '/data/vkara-vocal',
        });
    });
});
