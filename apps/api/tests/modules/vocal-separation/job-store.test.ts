import { describe, expect, it } from 'vitest';

import {
    createVocalJobStore,
    hashVocalSecret,
    isVocalJobTokenValid,
    type VocalJob,
    type VocalJobRedis,
} from '@/modules/vocal-separation/job-store';

function createFakeRedis(): VocalJobRedis {
    const values = new Map<string, string>();
    const sets = new Map<string, Set<string>>();
    return {
        async get(key) {
            return values.get(key) ?? null;
        },
        async set(key, value) {
            values.set(key, value);
            return 'OK';
        },
        async del(key) {
            values.delete(key);
            return 1;
        },
        async lpush() {
            return 1;
        },
        async sadd(key, value) {
            const members = sets.get(key) ?? new Set<string>();
            members.add(value);
            sets.set(key, members);
            return 1;
        },
        async srem(key, value) {
            sets.get(key)?.delete(value);
            return 1;
        },
        async smembers(key) {
            return [...(sets.get(key) ?? [])];
        },
    };
}

const job: VocalJob = {
    id: '9a1d1d6a-4c44-4d01-9cd8-0eb0fa8cf9e8',
    ownerKeyHash: 'owner-hash',
    tokenHash: hashVocalSecret('job-secret'),
    inputPath: 'input.mp3',
    inputBytes: 100,
    createdAt: 1_000,
    updatedAt: 1_000,
    expiresAt: 10_000,
    status: 'queued',
};

describe('vocal separation job store', () => {
    it('stores private job state and queues only a safe relative input path', async () => {
        const pushed: string[] = [];
        const redis = createFakeRedis();
        const originalLpush = redis.lpush;
        redis.lpush = async (_key, value) => {
            pushed.push(value);
            return originalLpush.call(redis, _key, value);
        };
        const store = createVocalJobStore(redis, { ttlSeconds: 60 });

        await store.create(job);

        expect(await store.get(job.id)).toEqual(job);
        expect(JSON.parse(pushed[0]!)).toEqual({ jobId: job.id, inputPath: 'input.mp3' });
    });

    it('authenticates the bearer secret by hash and reports active owner usage', async () => {
        const store = createVocalJobStore(createFakeRedis(), { ttlSeconds: 60 });
        await store.create(job);

        expect(isVocalJobTokenValid(job, 'job-secret')).toBe(true);
        expect(isVocalJobTokenValid(job, 'wrong-secret')).toBe(false);
        expect(await store.getOwnerUsage('owner-hash')).toEqual({ activeJobs: 1, storageBytes: 100 });
    });
});
