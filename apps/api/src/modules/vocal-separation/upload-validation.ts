import { DEFAULT_VOCAL_MAX_UPLOAD_BYTES } from '@vkara/env';

export { DEFAULT_VOCAL_MAX_UPLOAD_BYTES } from '@vkara/env';

export type AudioUploadValidationInput = {
    fileName: string;
    contentType?: string | null;
    size: number;
    header: Uint8Array;
    rightsConfirmed: boolean;
};

export type AudioUploadValidationResult =
    | { ok: true; extension: 'mp3' | 'wav' | 'flac'; contentType: string }
    | { ok: false; code: 'rights_required' | 'too_large' | 'unsupported_type' | 'invalid_audio' };

const MIME_TYPES: Record<'mp3' | 'wav' | 'flac', readonly string[]> = {
    mp3: ['audio/mpeg', 'audio/mp3', 'audio/mpeg3'],
    wav: ['audio/wav', 'audio/x-wav', 'audio/wave'],
    flac: ['audio/flac', 'audio/x-flac'],
};

function readAscii(header: Uint8Array, start: number, length: number): string {
    return String.fromCharCode(...header.slice(start, start + length));
}

function hasSignature(extension: 'mp3' | 'wav' | 'flac', header: Uint8Array): boolean {
    if (extension === 'flac') {
        return readAscii(header, 0, 4) === 'fLaC';
    }
    if (extension === 'wav') {
        return readAscii(header, 0, 4) === 'RIFF' && readAscii(header, 8, 4) === 'WAVE';
    }
    return (
        readAscii(header, 0, 3) === 'ID3' ||
        (header.length >= 2 && header[0] === 0xff && (header[1]! & 0xe0) === 0xe0)
    );
}

export function validateAudioUpload(
    input: AudioUploadValidationInput,
    maxUploadBytes = DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
): AudioUploadValidationResult {
    if (!input.rightsConfirmed) {
        return { ok: false, code: 'rights_required' };
    }
    if (!Number.isSafeInteger(input.size) || input.size <= 0 || input.size > maxUploadBytes) {
        return { ok: false, code: 'too_large' };
    }

    const extension = input.fileName.trim().toLowerCase().split('.').at(-1);
    if (extension !== 'mp3' && extension !== 'wav' && extension !== 'flac') {
        return { ok: false, code: 'unsupported_type' };
    }

    const contentType = input.contentType?.trim().toLowerCase() ?? '';
    if (contentType && !MIME_TYPES[extension].includes(contentType)) {
        return { ok: false, code: 'invalid_audio' };
    }
    if (!hasSignature(extension, input.header)) {
        return { ok: false, code: 'invalid_audio' };
    }

    return {
        ok: true,
        extension,
        contentType: contentType || MIME_TYPES[extension][0]!,
    };
}
