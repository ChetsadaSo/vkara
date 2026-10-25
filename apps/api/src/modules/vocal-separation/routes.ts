import { randomBytes, randomUUID } from 'node:crypto';

import { Elysia } from 'elysia';
import { getVocalSeparationConfig, type VocalSeparationConfig } from '@vkara/env';

import { createVocalJobStore, hashVocalSecret, isVocalJobTokenValid, type VocalJob, type VocalJobRedis } from './job-store';
import { LocalVocalStorage, type VocalInputPath, type VocalOutputTrack } from './storage';
import { validateAudioUpload } from './upload-validation';

type UploadFileLike = File;

export type VocalSeparationRouteOptions = {
    config?: VocalSeparationConfig;
    redisClient?: VocalJobRedis;
    storage?: LocalVocalStorage;
    now?: () => number;
};

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function isUploadFile(value: FormDataEntryValue | null): value is UploadFileLike {
    return (
        typeof File !== 'undefined' &&
        value instanceof File &&
        typeof value.name === 'string' &&
        typeof value.arrayBuffer === 'function'
    );
}

function resolveOwnerKey(request: Request): string {
    const deviceHeader = request.headers.get('x-vkara-device-id')?.trim();
    const cookie = request.headers.get('cookie') ?? '';
    const deviceCookie = cookie
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith('vkara_did='))
        ?.slice('vkara_did='.length)
        .trim();
    return hashVocalSecret((deviceHeader || deviceCookie || 'anonymous').slice(0, 256));
}

function readJobToken(request: Request): string | null {
    const direct = request.headers.get('x-vkara-job-token')?.trim();
    if (direct) return direct;
    const authorization = request.headers.get('authorization')?.trim();
    if (!authorization?.toLowerCase().startsWith('bearer ')) return null;
    const token = authorization.slice('bearer '.length).trim();
    return token || null;
}

function publicJob(job: VocalJob) {
    return {
        id: job.id,
        status: job.status,
        createdAt: new Date(job.createdAt).toISOString(),
        updatedAt: new Date(job.updatedAt).toISOString(),
        expiresAt: new Date(job.expiresAt).toISOString(),
        outputs: job.status === 'completed' ? ['vocals', 'accompaniment'] : [],
        ...(job.error ? { error: job.error } : {}),
    };
}

function fail(set: { status?: number | string }, status: number, error: string) {
    set.status = status;
    return { enabled: true, error };
}

export function createVocalSeparationElysia(
    options: VocalSeparationRouteOptions = {},
) {
    const config = options.config ?? getVocalSeparationConfig({});
    if (!config.enabled) {
        return new Elysia({ name: 'vocal-separation' });
    }

    if (!options.redisClient) {
        throw new Error('Vocal separation routes require a Redis client when enabled');
    }
    const redisClient = options.redisClient;
    const storage = options.storage ?? new LocalVocalStorage(config.storageDir);
    const now = options.now ?? Date.now;
    const store = createVocalJobStore(redisClient, { ttlSeconds: config.jobTtlSeconds });

    async function cleanup(): Promise<void> {
        await store
            .cleanupExpired(now(), (jobId) => storage.removeJob(jobId))
            .catch(() => undefined);
    }

    async function authorizedJob(
        jobId: string,
        request: Request,
        set: { status?: number | string },
    ): Promise<VocalJob | Response> {
        if (!JOB_ID_PATTERN.test(jobId)) return fail(set, 404, 'not_found') as never;
        const job = await store.get(jobId);
        if (!job) return fail(set, 404, 'not_found') as never;
        const token = readJobToken(request);
        if (!token || !isVocalJobTokenValid(job, token)) {
            return fail(set, 401, 'unauthorized') as never;
        }
        return job;
    }

    return new Elysia({ name: 'vocal-separation' })
        .post('/vocal-separation/jobs', async ({ request, set }) => {
            await cleanup();
            const form = await request.formData().catch(() => null);
            const file = form ? form.get('file') : null;
            const rightsConfirmed = form?.get('rightsConfirmed') === 'true';
            if (!isUploadFile(file)) {
                return fail(set, 400, 'file_required');
            }
            if (!rightsConfirmed) {
                return fail(set, 400, 'rights_required');
            }

            if (file.size > config.maxUploadBytes) {
                return fail(set, 413, 'too_large');
            }
            let data: Uint8Array;
            try {
                data = new Uint8Array(await file.arrayBuffer());
            } catch {
                return fail(set, 400, 'invalid_audio');
            }
            const validation = validateAudioUpload(
                {
                    fileName: file.name,
                    contentType: file.type,
                    size: data.byteLength,
                    header: data.slice(0, 16),
                    rightsConfirmed,
                },
                config.maxUploadBytes,
            );
            if (!validation.ok) {
                const status = validation.code === 'too_large' ? 413 : 400;
                return fail(set, status, validation.code);
            }

            const ownerKeyHash = resolveOwnerKey(request);
            const usage = await store.getOwnerUsage(ownerKeyHash);
            if (usage.activeJobs >= config.maxActiveJobs) {
                return fail(set, 429, 'active_limit');
            }
            if (usage.storageBytes + data.byteLength > config.maxStorageBytes) {
                return fail(set, 413, 'storage_limit');
            }

            const id = randomUUID();
            const token = randomBytes(32).toString('base64url');
            const inputPath = `input.${validation.extension}` as VocalInputPath;
            const timestamp = now();
            const job: VocalJob = {
                id,
                ownerKeyHash,
                tokenHash: hashVocalSecret(token),
                inputPath,
                inputBytes: data.byteLength,
                createdAt: timestamp,
                updatedAt: timestamp,
                expiresAt: timestamp + config.jobTtlSeconds * 1000,
                status: 'queued',
            };

            try {
                await storage.writeInput(id, inputPath, data);
                await store.create(job);
            } catch {
                await storage.removeJob(id).catch(() => undefined);
                await store.remove(job).catch(() => undefined);
                return fail(set, 503, 'unavailable');
            }

            return {
                enabled: true,
                job: publicJob(job),
                accessToken: token,
            };
        })
        .get('/vocal-separation/jobs/:jobId', async ({ params, request, set }) => {
            await cleanup();
            const job = await authorizedJob(params.jobId, request, set);
            if (job instanceof Response) return job;
            return { enabled: true, job: publicJob(job) };
        })
        .post('/vocal-separation/jobs/:jobId/cancel', async ({ params, request, set }) => {
            await cleanup();
            const job = await authorizedJob(params.jobId, request, set);
            if (job instanceof Response) return job;
            const updated =
                job.status === 'queued' || job.status === 'processing'
                    ? await store.update(params.jobId, (current) => ({
                          ...current,
                          status: 'cancelled',
                          error: 'cancelled',
                      }))
                    : job;
            return { enabled: true, job: publicJob(updated ?? job) };
        })
        .get('/vocal-separation/jobs/:jobId/audio/:track', async ({ params, request, set }) => {
            await cleanup();
            const job = await authorizedJob(params.jobId, request, set);
            if (job instanceof Response) return job;
            if (job.status !== 'completed') {
                return fail(set, 409, 'not_ready');
            }
            if (params.track !== 'vocals' && params.track !== 'accompaniment') {
                return fail(set, 404, 'not_found');
            }
            try {
                const audio = await storage.readOutput(params.jobId, params.track as VocalOutputTrack);
                return new Response(audio, {
                    headers: {
                        'cache-control': 'private, no-store',
                        'content-type': 'audio/wav',
                        'content-length': String(audio.byteLength),
                    },
                });
            } catch {
                return fail(set, 404, 'output_missing');
            }
        });
}
