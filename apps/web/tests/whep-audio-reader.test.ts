import { describe, expect, it } from 'vitest';

import { resolveWhepSessionUrl } from '@/lib/whep-audio-reader';

describe('WHEP session URL resolution', () => {
    it('resolves a relative request URL before validating the session origin', () => {
        expect(
            resolveWhepSessionUrl(
                'https://karaoke.surerod.com/api/music-bridge/whep/session-1',
                '/api/music-bridge/whep',
                'https://karaoke.surerod.com/th',
            ),
        ).toBe('https://karaoke.surerod.com/api/music-bridge/whep/session-1');
    });

    it('rejects a session URL from another origin', () => {
        expect(
            resolveWhepSessionUrl(
                'https://example.com/api/music-bridge/whep/session-1',
                '/api/music-bridge/whep',
                'https://karaoke.surerod.com/th',
            ),
        ).toBeNull();
    });
});
