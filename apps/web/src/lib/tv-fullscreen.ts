type FullscreenDocument = Pick<
    Document,
    'fullscreenElement' | 'documentElement' | 'exitFullscreen'
>;
type FullscreenElement = Pick<HTMLElement, 'ownerDocument' | 'requestFullscreen'>;

export async function toggleDocumentFullscreen(
    ownerDocument: FullscreenDocument = document,
): Promise<boolean> {
    try {
        if (ownerDocument.fullscreenElement) {
            await ownerDocument.exitFullscreen();
            return false;
        }

        const requestFullscreen = ownerDocument.documentElement.requestFullscreen;
        if (typeof requestFullscreen !== 'function') {
            return false;
        }

        await requestFullscreen.call(ownerDocument.documentElement);
        return true;
    } catch {
        return Boolean(ownerDocument.fullscreenElement);
    }
}

/** Toggle fullscreen for one visual surface instead of the whole application shell. */
export async function toggleElementFullscreen(element: FullscreenElement): Promise<boolean> {
    const ownerDocument = element.ownerDocument;

    try {
        if (ownerDocument.fullscreenElement) {
            await ownerDocument.exitFullscreen();
            return false;
        }

        if (typeof element.requestFullscreen !== 'function') {
            return false;
        }

        await element.requestFullscreen();
        return true;
    } catch {
        return Boolean(ownerDocument.fullscreenElement);
    }
}
