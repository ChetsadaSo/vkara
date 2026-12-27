type FullscreenDocument = Pick<
    Document,
    'fullscreenElement' | 'documentElement' | 'exitFullscreen'
>;
type FullscreenElement = Pick<HTMLElement, 'ownerDocument' | 'requestFullscreen'> & {
    classList?: DOMTokenList;
};

const CSS_FULLSCREEN_CLASS = 'vkara-css-fullscreen';
const CSS_DOCUMENT_FULLSCREEN_CLASS = 'vkara-css-document-fullscreen';
const CSS_FULLSCREEN_LOCK_CLASS = 'vkara-css-fullscreen-lock';

function enableDocumentCssFullscreen(ownerDocument: FullscreenDocument): boolean {
    const classList = ownerDocument.documentElement.classList;
    if (!classList) {
        return false;
    }

    classList.add(CSS_DOCUMENT_FULLSCREEN_CLASS, CSS_FULLSCREEN_LOCK_CLASS);
    return true;
}

function disableDocumentCssFullscreen(ownerDocument: FullscreenDocument): void {
    ownerDocument.documentElement.classList?.remove(
        CSS_DOCUMENT_FULLSCREEN_CLASS,
        CSS_FULLSCREEN_LOCK_CLASS,
    );
}

function enableElementCssFullscreen(element: FullscreenElement): boolean {
    if (!element.classList) {
        return false;
    }

    element.classList.add(CSS_FULLSCREEN_CLASS);
    element.ownerDocument.documentElement.classList?.add(CSS_FULLSCREEN_LOCK_CLASS);
    return true;
}

function disableElementCssFullscreen(element: FullscreenElement): void {
    element.classList?.remove(CSS_FULLSCREEN_CLASS);
    element.ownerDocument.documentElement.classList?.remove(CSS_FULLSCREEN_LOCK_CLASS);
}

export function isCssFullscreenElement(element: FullscreenElement | null): boolean {
    return Boolean(element?.classList?.contains(CSS_FULLSCREEN_CLASS));
}

export function isCssDocumentFullscreen(ownerDocument: FullscreenDocument = document): boolean {
    return Boolean(
        ownerDocument.documentElement.classList?.contains(CSS_DOCUMENT_FULLSCREEN_CLASS),
    );
}

export async function toggleDocumentFullscreen(
    ownerDocument: FullscreenDocument = document,
): Promise<boolean> {
    if (isCssDocumentFullscreen(ownerDocument)) {
        disableDocumentCssFullscreen(ownerDocument);
        return false;
    }

    try {
        if (ownerDocument.fullscreenElement) {
            await ownerDocument.exitFullscreen();
            return false;
        }

        const requestFullscreen = ownerDocument.documentElement.requestFullscreen;
        if (typeof requestFullscreen !== 'function') {
            return enableDocumentCssFullscreen(ownerDocument);
        }

        await requestFullscreen.call(ownerDocument.documentElement);
        return true;
    } catch {
        return (
            Boolean(ownerDocument.fullscreenElement) || enableDocumentCssFullscreen(ownerDocument)
        );
    }
}

/** Toggle fullscreen for one visual surface instead of the whole application shell. */
export async function toggleElementFullscreen(element: FullscreenElement): Promise<boolean> {
    const ownerDocument = element.ownerDocument;

    if (isCssFullscreenElement(element)) {
        disableElementCssFullscreen(element);
        return false;
    }

    try {
        if (ownerDocument.fullscreenElement) {
            await ownerDocument.exitFullscreen();
            return false;
        }

        if (typeof element.requestFullscreen !== 'function') {
            return enableElementCssFullscreen(element);
        }

        await element.requestFullscreen();
        return true;
    } catch {
        return Boolean(ownerDocument.fullscreenElement) || enableElementCssFullscreen(element);
    }
}
