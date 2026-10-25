import { describe, expect, it, vi } from 'vitest';

import { toggleDocumentFullscreen } from '@/lib/tv-fullscreen';

describe('toggleDocumentFullscreen', () => {
    it('requests fullscreen for the document root when not active', async () => {
        const requestFullscreen = vi.fn(async () => undefined);
        const documentLike = {
            fullscreenElement: null,
            documentElement: { requestFullscreen },
            exitFullscreen: vi.fn(async () => undefined),
        } as unknown as Document;

        await expect(toggleDocumentFullscreen(documentLike)).resolves.toBe(true);
        expect(requestFullscreen).toHaveBeenCalledOnce();
        expect(documentLike.exitFullscreen).not.toHaveBeenCalled();
    });

    it('exits fullscreen when the document is already active', async () => {
        const exitFullscreen = vi.fn(async () => undefined);
        const documentLike = {
            fullscreenElement: {} as Element,
            documentElement: { requestFullscreen: vi.fn() },
            exitFullscreen,
        } as unknown as Document;

        await expect(toggleDocumentFullscreen(documentLike)).resolves.toBe(false);
        expect(exitFullscreen).toHaveBeenCalledOnce();
    });

    it('returns false when fullscreen is unavailable or denied', async () => {
        const documentLike = {
            fullscreenElement: null,
            documentElement: {},
            exitFullscreen: vi.fn(),
        } as unknown as Document;

        await expect(toggleDocumentFullscreen(documentLike)).resolves.toBe(false);
    });
});
