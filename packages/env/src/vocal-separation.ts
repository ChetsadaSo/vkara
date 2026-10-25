import { parseEnvFlagValue, parseEnvPositiveIntValue } from './base';

export const DEFAULT_VOCAL_MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const DEFAULT_VOCAL_JOB_TTL_SECONDS = 24 * 60 * 60;
export const DEFAULT_VOCAL_MAX_ACTIVE_JOBS = 2;
export const DEFAULT_VOCAL_MAX_STORAGE_BYTES = 500 * 1024 * 1024;
export const DEFAULT_VOCAL_STORAGE_DIR = '/data/vkara-vocal';

export type VocalSeparationRawConfig = {
    VKARA_VOCAL_SEPARATION?: string;
    VKARA_VOCAL_MAX_UPLOAD_BYTES?: string | number;
    VKARA_VOCAL_JOB_TTL_SECONDS?: string | number;
    VKARA_VOCAL_MAX_ACTIVE_JOBS?: string | number;
    VKARA_VOCAL_MAX_STORAGE_BYTES?: string | number;
    VKARA_VOCAL_STORAGE_DIR?: string;
};

export type VocalSeparationConfig = {
    enabled: boolean;
    maxUploadBytes: number;
    jobTtlSeconds: number;
    maxActiveJobs: number;
    maxStorageBytes: number;
    storageDir: string;
};

function parseAbsoluteStorageDir(raw: string | undefined): string {
    const value = raw?.trim();
    return value && value.startsWith('/') ? value : DEFAULT_VOCAL_STORAGE_DIR;
}

function parsePositiveInt(raw: string | number | undefined, fallback: number): number {
    return parseEnvPositiveIntValue(raw === undefined ? undefined : String(raw), fallback);
}

export function isVocalSeparationEnabled(config: VocalSeparationRawConfig): boolean {
    return parseEnvFlagValue(config.VKARA_VOCAL_SEPARATION, false);
}

export function getVocalSeparationConfig(
    config: VocalSeparationRawConfig & { enabled?: boolean },
): VocalSeparationConfig {
    return {
        enabled: config.enabled ?? isVocalSeparationEnabled(config),
        maxUploadBytes: parsePositiveInt(
            config.VKARA_VOCAL_MAX_UPLOAD_BYTES,
            DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
        ),
        jobTtlSeconds: parsePositiveInt(
            config.VKARA_VOCAL_JOB_TTL_SECONDS,
            DEFAULT_VOCAL_JOB_TTL_SECONDS,
        ),
        maxActiveJobs: parsePositiveInt(
            config.VKARA_VOCAL_MAX_ACTIVE_JOBS,
            DEFAULT_VOCAL_MAX_ACTIVE_JOBS,
        ),
        maxStorageBytes: parsePositiveInt(
            config.VKARA_VOCAL_MAX_STORAGE_BYTES,
            DEFAULT_VOCAL_MAX_STORAGE_BYTES,
        ),
        storageDir: parseAbsoluteStorageDir(config.VKARA_VOCAL_STORAGE_DIR),
    };
}
