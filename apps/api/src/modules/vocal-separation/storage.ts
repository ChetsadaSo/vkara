import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type VocalInputPath = 'input.mp3' | 'input.wav' | 'input.flac';
export type VocalOutputTrack = 'vocals' | 'accompaniment';

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const INPUT_FILES = new Set<VocalInputPath>(['input.mp3', 'input.wav', 'input.flac']);
const OUTPUT_FILES: Record<VocalOutputTrack, 'vocals.wav' | 'accompaniment.wav'> = {
    vocals: 'vocals.wav',
    accompaniment: 'accompaniment.wav',
};

export function assertSafeVocalJobId(jobId: string): void {
    if (!JOB_ID_PATTERN.test(jobId)) {
        throw new Error('invalid vocal separation job id');
    }
}

export function getVocalJobDirectory(storageDir: string, jobId: string): string {
    assertSafeVocalJobId(jobId);
    return path.join(storageDir, jobId);
}

export function getVocalInputPath(
    storageDir: string,
    jobId: string,
    inputPath: VocalInputPath,
): string {
    if (!INPUT_FILES.has(inputPath)) throw new Error('invalid vocal input path');
    return path.join(getVocalJobDirectory(storageDir, jobId), inputPath);
}

export function getVocalOutputPath(
    storageDir: string,
    jobId: string,
    track: VocalOutputTrack,
): string {
    return path.join(getVocalJobDirectory(storageDir, jobId), OUTPUT_FILES[track]);
}

export class LocalVocalStorage {
    constructor(public readonly storageDir: string) {}

    async ensureJobDirectory(jobId: string): Promise<void> {
        await mkdir(getVocalJobDirectory(this.storageDir, jobId), { recursive: true, mode: 0o700 });
    }

    async writeInput(jobId: string, inputPath: VocalInputPath, data: Uint8Array): Promise<void> {
        await this.ensureJobDirectory(jobId);
        await writeFile(getVocalInputPath(this.storageDir, jobId, inputPath), data, { mode: 0o600 });
    }

    async readOutput(jobId: string, track: VocalOutputTrack): Promise<Buffer> {
        return readFile(getVocalOutputPath(this.storageDir, jobId, track));
    }

    async outputExists(jobId: string, track: VocalOutputTrack): Promise<boolean> {
        try {
            await stat(getVocalOutputPath(this.storageDir, jobId, track));
            return true;
        } catch {
            return false;
        }
    }

    async removeJob(jobId: string): Promise<void> {
        await rm(getVocalJobDirectory(this.storageDir, jobId), { recursive: true, force: true });
    }
}
