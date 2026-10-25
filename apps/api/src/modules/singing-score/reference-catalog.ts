import { readFile } from 'node:fs/promises';

import {
    MAX_REFERENCE_DURATION_MS,
    MAX_REFERENCE_NOTES,
    parseReferenceMelody,
    type ReferenceMelody,
} from '@vkara/singing-score';

export type ReferenceCatalogLimits = {
    maxNotes?: number;
    maxDurationMs?: number;
};

export type ReferenceCatalog = ReadonlyMap<string, ReferenceMelody>;

const MAX_CATALOG_REFERENCES = 2_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function readCatalogEntries(input: unknown): unknown[] | null {
    if (Array.isArray(input)) return input;
    if (!isRecord(input) || !Array.isArray(input.references)) return null;
    return input.references;
}

/** Parse a JSON catalog and fail closed if any reference is malformed or over its bounds. */
export function parseReferenceCatalog(
    input: unknown,
    limits: ReferenceCatalogLimits = {},
): Map<string, ReferenceMelody> | null {
    const entries = readCatalogEntries(input);
    if (!entries || entries.length > MAX_CATALOG_REFERENCES) return null;

    const maxNotes = Math.min(limits.maxNotes ?? MAX_REFERENCE_NOTES, MAX_REFERENCE_NOTES);
    const maxDurationMs = Math.min(
        limits.maxDurationMs ?? MAX_REFERENCE_DURATION_MS,
        MAX_REFERENCE_DURATION_MS,
    );
    if (maxNotes <= 0 || maxDurationMs <= 0) return null;

    const catalog = new Map<string, ReferenceMelody>();
    for (const entry of entries) {
        const reference = parseReferenceMelody(entry);
        if (
            !reference ||
            reference.notes.length > maxNotes ||
            reference.durationMs > maxDurationMs ||
            catalog.has(reference.videoId)
        ) {
            return null;
        }
        catalog.set(reference.videoId, reference);
    }
    return catalog;
}

/** Load the private catalog once per API route instance; file errors produce an empty catalog. */
export async function loadReferenceCatalog(
    catalogPath: string | undefined,
    limits: ReferenceCatalogLimits = {},
): Promise<ReferenceCatalog> {
    if (!catalogPath || !catalogPath.startsWith('/')) return new Map();
    try {
        const raw = await readFile(catalogPath, 'utf8');
        const parsed = parseReferenceCatalog(JSON.parse(raw), limits);
        return parsed ?? new Map();
    } catch {
        return new Map();
    }
}
