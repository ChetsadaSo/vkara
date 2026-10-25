import { describe, expect, it } from 'vitest';

import {
    DEFAULT_VOCAL_MAX_UPLOAD_BYTES,
    validateAudioUpload,
} from '@/modules/vocal-separation/upload-validation';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('vocal separation upload validation', () => {
    it('accepts rights-confirmed MP3, WAV, and FLAC signatures', () => {
        expect(
            validateAudioUpload({
                fileName: 'song.mp3',
                contentType: 'audio/mpeg',
                size: 10,
                header: bytes(0x49, 0x44, 0x33, 0x04),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: true, extension: 'mp3', contentType: 'audio/mpeg' });
        expect(
            validateAudioUpload({
                fileName: 'song.wav',
                contentType: 'audio/wav',
                size: 10,
                header: bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: true, extension: 'wav', contentType: 'audio/wav' });
        expect(
            validateAudioUpload({
                fileName: 'song.flac',
                contentType: 'audio/flac',
                size: 10,
                header: bytes(0x66, 0x4c, 0x61, 0x43, 0),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: true, extension: 'flac', contentType: 'audio/flac' });
    });

    it('rejects missing rights confirmation, mismatched signatures, and oversized files', () => {
        expect(
            validateAudioUpload({
                fileName: 'song.mp3',
                contentType: 'audio/mpeg',
                size: 10,
                header: bytes(0x49, 0x44, 0x33),
                rightsConfirmed: false,
            }),
        ).toEqual({ ok: false, code: 'rights_required' });

        expect(
            validateAudioUpload({
                fileName: 'song.mp3',
                contentType: 'audio/mpeg',
                size: 10,
                header: bytes(0x52, 0x49, 0x46, 0x46),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: false, code: 'invalid_audio' });

        expect(
            validateAudioUpload({
                fileName: 'song.txt',
                contentType: 'text/plain',
                size: 10,
                header: bytes(0x49, 0x44, 0x33),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: false, code: 'unsupported_type' });

        expect(
            validateAudioUpload({
                fileName: 'song.wav',
                contentType: 'audio/wav',
                size: DEFAULT_VOCAL_MAX_UPLOAD_BYTES + 1,
                header: bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: false, code: 'too_large' });
    });

    it('does not trust a misleading extension or MIME type', () => {
        expect(
            validateAudioUpload({
                fileName: 'song.wav',
                contentType: 'audio/mpeg',
                size: 10,
                header: bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45),
                rightsConfirmed: true,
            }),
        ).toEqual({ ok: false, code: 'invalid_audio' });
    });
});
