import { describe, expect, it, vi } from 'vitest';

import { toggleDocumentFullscreen, toggleElementFullscreen } from '@/lib/tv-fullscreen';

function createClassList() {
    const values = new Set<string>();
    return {
        add: (...names: string[]) => names.forEach((name) => values.add(name)),
        remove: (...names: string[]) => names.forEach((name) => values.delete(name)),
        contains: (name: string) => values.has(name),
    } as unknown as DOMTokenList;
}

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

    it('uses a CSS document fallback when the Fullscreen API is missing', async () => {
        const classList = createClassList();
        const documentLike = {
            fullscreenElement: null,
            documentElement: { classList },
            exitFullscreen: vi.fn(),
        } as unknown as Document;

        await expect(toggleDocumentFullscreen(documentLike)).resolves.toBe(true);
        expect(classList.contains('vkara-css-document-fullscreen')).toBe(true);

        await expect(toggleDocumentFullscreen(documentLike)).resolves.toBe(false);
        expect(classList.contains('vkara-css-document-fullscreen')).toBe(false);
    });
});

describe('toggleElementFullscreen', () => {
    it('requests fullscreen for the supplied visual surface', async () => {
        const requestFullscreen = vi.fn(async () => undefined);
        const element = {
            ownerDocument: {
                fullscreenElement: null,
                exitFullscreen: vi.fn(async () => undefined),
            },
            requestFullscreen,
        } as unknown as HTMLElement;

        await expect(toggleElementFullscreen(element)).resolves.toBe(true);
        expect(requestFullscreen).toHaveBeenCalledOnce();
        expect(element.ownerDocument.exitFullscreen).not.toHaveBeenCalled();
    });

    it('exits the active surface fullscreen state', async () => {
        const exitFullscreen = vi.fn(async () => undefined);
        const element = {
            ownerDocument: {
                fullscreenElement: {} as Element,
                exitFullscreen,
            },
            requestFullscreen: vi.fn(),
        } as unknown as HTMLElement;

        await expect(toggleElementFullscreen(element)).resolves.toBe(false);
        expect(exitFullscreen).toHaveBeenCalledOnce();
    });

    it('uses a CSS surface fallback when requestFullscreen is missing', async () => {
        const classList = createClassList();
        const element = {
            ownerDocument: {
                fullscreenElement: null,
                documentElement: { classList: createClassList() },
                exitFullscreen: vi.fn(),
            },
            classList,
        } as unknown as HTMLElement;

        await expect(toggleElementFullscreen(element)).resolves.toBe(true);
        expect(classList.contains('vkara-css-fullscreen')).toBe(true);

        await expect(toggleElementFullscreen(element)).resolves.toBe(false);
        expect(classList.contains('vkara-css-fullscreen')).toBe(false);
    });
});
