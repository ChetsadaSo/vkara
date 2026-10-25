import { describe, expect, it } from 'vitest';

import { createSingingScoreElysia, type SingingScoreRouteConfig } from '@/modules/singing-score/routes';
import { parseReferenceCatalog } from '@/modules/singing-score/reference-catalog';

const reference = {
    version: 1 as const,
    id: 'licensed-demo',
    videoId: 'video123',
    durationMs: 2_000,
    source: 'rights-confirmed-manual' as const,
    rightsConfirmed: true as const,
    notes: [{ startMs: 0, endMs: 1_000, midi: 60 }],
};

const enabledConfig: SingingScoreRouteConfig = {
    enabled: true,
    catalogPath: '/private/secret/melodies.json',
    maxNotes: 2_000,
    maxDurationMs: 900_000,
};

describe('singing score routes', () => {
    it('keeps the feature absent while the flag is off', async () => {
        const app = createSingingScoreElysia({
            config: { ...enabledConfig, enabled: false },
            catalog: new Map(),
        });
        const response = await app.handle(new Request('http://localhost/singing-score/reference/video123'));
        expect(response.status).toBe(404);
    });

    it('returns an exact supported reference without exposing catalog details', async () => {
        const catalog = parseReferenceCatalog({ references: [reference] });
        const app = createSingingScoreElysia({ config: enabledConfig, catalog: catalog! });
        const response = await app.handle(
            new Request('http://localhost/singing-score/reference/video123'),
        );

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            enabled: true,
            supported: true,
            reference,
        });
    });

    it('reports unsupported when the exact video has no reference', async () => {
        const app = createSingingScoreElysia({ config: enabledConfig, catalog: new Map() });
        const response = await app.handle(
            new Request('http://localhost/singing-score/reference/missing123'),
        );

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ enabled: true, supported: false });
    });

    it('fails closed for an invalid or unreadable catalog without leaking its path', async () => {
        const app = createSingingScoreElysia({ config: enabledConfig });
        const response = await app.handle(
            new Request('http://localhost/singing-score/reference/video123'),
        );
        const body = await response.text();

        expect(response.status).toBe(200);
        expect(body).not.toContain('/private/secret/melodies.json');
        expect(JSON.parse(body)).toEqual({ enabled: true, supported: false });
    });
});
