import { createHash, timingSafeEqual } from 'node:crypto';

export const VOCAL_QUEUE_KEY = 'vkara:vocal-separation:queue';
const VOCAL_JOB_PREFIX = 'vkara:vocal-separation:job:';
const VOCAL_OWNER_PREFIX = 'vkara:vocal-separation:owner:';
const VOCAL_ALL_JOBS_KEY = 'vkara:vocal-separation:jobs';

export type VocalJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export type VocalJob = {
    id: string;
    ownerKeyHash: string;
    tokenHash: string;
    inputPath: 'input.mp3' | 'input.wav' | 'input.flac';
    inputBytes: number;
    createdAt: number;
    updatedAt: number;
    expiresAt: number;
    status: VocalJobStatus;
    error?: 'separation_failed' | 'cancelled';
};

export type VocalJobRedis = {
    get(key: string): Promise<string | null>;
    set(
        key: string,
        value: string,
        mode?: 'EX',
        seconds?: number,
    ): Promise<unknown>;
    del(key: string): Promise<unknown>;
    lpush(key: string, value: string): Promise<unknown>;
    sadd(key: string, value: string): Promise<unknown>;
    srem(key: string, value: string): Promise<unknown>;
    smembers(key: string): Promise<string[]>;
};

export type VocalJobStore = ReturnType<typeof createVocalJobStore>;

export function hashVocalSecret(secret: string): string {
    return createHash('sha256').update(secret, 'utf8').digest('hex');
}

export function isVocalJobTokenValid(job: VocalJob, token: string): boolean {
    const expected = Buffer.from(job.tokenHash, 'utf8');
    const actual = Buffer.from(hashVocalSecret(token), 'utf8');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function jobKey(jobId: string): string {
    return `${VOCAL_JOB_PREFIX}${jobId}`;
}

function ownerKey(ownerHash: string): string {
    return `${VOCAL_OWNER_PREFIX}${ownerHash}`;
}

function activeStatus(status: VocalJobStatus): boolean {
    return status === 'queued' || status === 'processing';
}

function ttlForJob(job: VocalJob, fallbackSeconds: number): number {
    const remaining = Math.ceil((job.expiresAt - Date.now()) / 1000);
    return Math.max(1, Math.min(fallbackSeconds, remaining));
}

export function createVocalJobStore(redis: VocalJobRedis, options: { ttlSeconds: number }) {
    async function get(jobId: string): Promise<VocalJob | null> {
        const raw = await redis.get(jobKey(jobId));
        if (!raw) return null;
        try {
            return JSON.parse(raw) as VocalJob;
        } catch {
            return null;
        }
    }

    async function save(job: VocalJob): Promise<void> {
        await redis.set(jobKey(job.id), JSON.stringify(job), 'EX', ttlForJob(job, options.ttlSeconds));
    }

    async function update(
        jobId: string,
        updater: (job: VocalJob) => VocalJob,
    ): Promise<VocalJob | null> {
        const current = await get(jobId);
        if (!current) return null;
        const next = updater({ ...current, updatedAt: Date.now() });
        await save(next);
        return next;
    }

    async function create(job: VocalJob): Promise<void> {
        await save(job);
        await redis.sadd(VOCAL_ALL_JOBS_KEY, job.id);
        await redis.sadd(ownerKey(job.ownerKeyHash), job.id);
        await redis.lpush(
            VOCAL_QUEUE_KEY,
            JSON.stringify({ jobId: job.id, inputPath: job.inputPath }),
        );
    }

    async function remove(job: VocalJob): Promise<void> {
        await redis.del(jobKey(job.id));
        await redis.srem(VOCAL_ALL_JOBS_KEY, job.id);
        await redis.srem(ownerKey(job.ownerKeyHash), job.id);
    }

    async function getOwnerUsage(ownerHash: string): Promise<{
        activeJobs: number;
        storageBytes: number;
    }> {
        const ids = await redis.smembers(ownerKey(ownerHash));
        let activeJobs = 0;
        let storageBytes = 0;
        for (const id of ids) {
            const job = await get(id);
            if (!job) {
                await redis.srem(ownerKey(ownerHash), id);
                await redis.srem(VOCAL_ALL_JOBS_KEY, id);
                continue;
            }
            if (activeStatus(job.status)) activeJobs += 1;
            storageBytes += job.inputBytes;
        }
        return { activeJobs, storageBytes };
    }

    async function cleanupExpired(now = Date.now(), removeStorage?: (jobId: string) => Promise<void>) {
        const ids = await redis.smembers(VOCAL_ALL_JOBS_KEY);
        for (const id of ids) {
            const job = await get(id);
            if (!job) {
                await redis.srem(VOCAL_ALL_JOBS_KEY, id);
                continue;
            }
            if (job.expiresAt > now) continue;
            await remove(job);
            await removeStorage?.(job.id);
        }
    }

    return { get, save, update, create, remove, getOwnerUsage, cleanupExpired };
}
