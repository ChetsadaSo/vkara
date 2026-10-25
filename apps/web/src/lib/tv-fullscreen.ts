type FullscreenDocument = Pick<Document, 'fullscreenElement' | 'documentElement' | 'exitFullscreen'>;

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
