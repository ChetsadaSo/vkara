import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { createVocalSeparationElysia } from '@/modules/vocal-separation/routes';
import { getVocalOutputPath, LocalVocalStorage } from '@/modules/vocal-separation/storage';
import type { VocalJobRedis } from '@/modules/vocal-separation/job-store';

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

function enabledConfig(storageDir: string) {
    return {
        enabled: true,
        maxUploadBytes: 1024,
        jobTtlSeconds: 3600,
        maxActiveJobs: 2,
        maxStorageBytes: 4096,
        storageDir,
    } as const;
}

describe('vocal separation routes', () => {
    it('keeps the feature absent while the flag is off', async () => {
        const app = createVocalSeparationElysia({ config: { ...enabledConfig('/tmp'), enabled: false } });
        const response = await app.handle(new Request('http://localhost/vocal-separation/jobs'));
        expect(response.status).toBe(404);
    });

    it('requires rights confirmation and protects queued jobs with a one-time token', async () => {
        const storageDir = await mkdtemp(path.join(os.tmpdir(), 'vkara-vocal-'));
        try {
            const redis = createFakeRedis();
            const app = createVocalSeparationElysia({
                config: enabledConfig(storageDir),
                redisClient: redis,
                storage: new LocalVocalStorage(storageDir),
                now: () => 1_000_000,
            });

            const denied = new FormData();
            denied.append('file', new File([new Uint8Array([0x49, 0x44, 0x33])], 'song.mp3', { type: 'audio/mpeg' }));
            denied.append('rightsConfirmed', 'false');
            const deniedResponse = await app.handle(
                new Request('http://localhost/vocal-separation/jobs', { method: 'POST', body: denied }),
            );
            expect(deniedResponse.status).toBe(400);
            expect(await deniedResponse.json()).toMatchObject({ error: 'rights_required' });

            const form = new FormData();
            form.append(
                'file',
                new File(
                    [new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])],
                    'song.wav',
                    { type: 'audio/wav' },
                ),
            );
            form.append('rightsConfirmed', 'true');
            const created = await app.handle(
                new Request('http://localhost/vocal-separation/jobs', { method: 'POST', body: form }),
            );
            expect(created.status).toBe(200);
            const createdBody = (await created.json()) as {
                job: { id: string; status: string };
                accessToken: string;
            };
            expect(createdBody.job.status).toBe('queued');
            expect(createdBody.accessToken).toHaveLength(43);

            const unauthorized = await app.handle(
                new Request(`http://localhost/vocal-separation/jobs/${createdBody.job.id}`),
            );
            expect(unauthorized.status).toBe(401);

            const status = await app.handle(
                new Request(`http://localhost/vocal-separation/jobs/${createdBody.job.id}`, {
                    headers: { 'x-vkara-job-token': createdBody.accessToken },
                }),
            );
            expect(status.status).toBe(200);
            expect(await status.json()).toMatchObject({ job: { status: 'queued' } });
        } finally {
            await rm(storageDir, { recursive: true, force: true });
        }
    });

    it('serves only fixed output tracks after the worker marks a job completed', async () => {
        const storageDir = await mkdtemp(path.join(os.tmpdir(), 'vkara-vocal-'));
        try {
            const redis = createFakeRedis();
            const storage = new LocalVocalStorage(storageDir);
            const app = createVocalSeparationElysia({
                config: enabledConfig(storageDir),
                redisClient: redis,
                storage,
                now: () => 1_000_000,
            });
            const form = new FormData();
            form.append(
                'file',
                new File(
                    [new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0])],
                    'song.flac',
                    { type: 'audio/flac' },
                ),
            );
            form.append('rightsConfirmed', 'true');
            const created = await app.handle(
                new Request('http://localhost/vocal-separation/jobs', { method: 'POST', body: form }),
            );
            const body = (await created.json()) as { job: { id: string }; accessToken: string };
            const key = `vkara:vocal-separation:job:${body.job.id}`;
            const saved = JSON.parse((await redis.get(key))!) as Record<string, unknown>;
            saved.status = 'completed';
            saved.updatedAt = 1_000_001;
            await redis.set(key, JSON.stringify(saved));
            await storage.ensureJobDirectory(body.job.id);
            await writeFile(getVocalOutputPath(storageDir, body.job.id, 'vocals'), Buffer.from('vocals'));
            await writeFile(
                getVocalOutputPath(storageDir, body.job.id, 'accompaniment'),
                Buffer.from('music'),
            );

            const response = await app.handle(
                new Request(`http://localhost/vocal-separation/jobs/${body.job.id}/audio/vocals`, {
                    headers: { authorization: `Bearer ${body.accessToken}` },
                }),
            );
            expect(response.status).toBe(200);
            expect(response.headers.get('content-type')).toBe('audio/wav');
            expect(await response.text()).toBe('vocals');
        } finally {
            await rm(storageDir, { recursive: true, force: true });
        }
    });
});
