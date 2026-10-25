import { parseEnvFlagValue, parseEnvPositiveIntValue } from './base';

export const DEFAULT_SINGING_SCORE_MAX_NOTES = 2_000;
export const DEFAULT_SINGING_SCORE_MAX_DURATION_MS = 15 * 60 * 1_000;

export type SingingScoreRawConfig = {
    VKARA_SINGING_SCORE?: string;
    VKARA_SINGING_REFERENCE_CATALOG_PATH?: string;
    VKARA_SINGING_MAX_REFERENCE_NOTES?: string | number;
    VKARA_SINGING_MAX_REFERENCE_DURATION_MS?: string | number;
};

export type SingingScoreConfig = {
    enabled: boolean;
    catalogPath?: string;
    maxNotes: number;
    maxDurationMs: number;
};

function parsePositiveInt(raw: string | number | undefined, fallback: number, maximum: number): number {
    const parsed = parseEnvPositiveIntValue(raw === undefined ? undefined : String(raw), fallback);
    return Math.min(parsed, maximum);
}

function parseCatalogPath(raw: string | undefined): string | undefined {
    const value = raw?.trim();
    return value && value.startsWith('/') ? value : undefined;
}

export function isSingingScoreEnabled(config: SingingScoreRawConfig): boolean {
    return parseEnvFlagValue(config.VKARA_SINGING_SCORE, false);
}

export function getSingingScoreConfig(config: SingingScoreRawConfig): SingingScoreConfig {
    return {
        enabled: isSingingScoreEnabled(config),
        catalogPath: parseCatalogPath(config.VKARA_SINGING_REFERENCE_CATALOG_PATH),
        maxNotes: parsePositiveInt(
            config.VKARA_SINGING_MAX_REFERENCE_NOTES,
            DEFAULT_SINGING_SCORE_MAX_NOTES,
            DEFAULT_SINGING_SCORE_MAX_NOTES,
        ),
        maxDurationMs: parsePositiveInt(
            config.VKARA_SINGING_MAX_REFERENCE_DURATION_MS,
            DEFAULT_SINGING_SCORE_MAX_DURATION_MS,
            DEFAULT_SINGING_SCORE_MAX_DURATION_MS,
        ),
    };
}
