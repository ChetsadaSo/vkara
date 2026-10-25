import { describe, expect, it } from 'vitest';

import { parseReferenceCatalog } from '@/modules/singing-score/reference-catalog';

const reference = {
    version: 1,
    id: 'licensed-demo',
    videoId: 'video123',
    durationMs: 2_000,
    source: 'rights-confirmed-manual',
    rightsConfirmed: true,
    notes: [{ startMs: 0, endMs: 1_000, midi: 60 }],
};

describe('singing score reference catalog', () => {
    it('indexes valid references by exact video id', () => {
        const catalog = parseReferenceCatalog({ references: [reference] });
        expect(catalog?.get('video123')).toEqual(reference);
        expect(catalog?.get('VIDEO123')).toBeUndefined();
    });

    it('fails closed for invalid entries and configured bounds', () => {
        expect(parseReferenceCatalog({ references: [{ ...reference, rightsConfirmed: false }] })).toBeNull();
        expect(
            parseReferenceCatalog(
                { references: [reference] },
                { maxNotes: 0, maxDurationMs: 2_000 },
            ),
        ).toBeNull();
        expect(
            parseReferenceCatalog(
                { references: [{ ...reference, durationMs: 3_000 }] },
                { maxNotes: 2_000, maxDurationMs: 2_500 },
            ),
        ).toBeNull();
    });
});
