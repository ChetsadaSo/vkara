import { resolveApiBaseUrl } from './client/api-client';

export type VocalSeparationStatus =
    | 'queued'
    | 'processing'
    | 'completed'
    | 'failed'
    | 'cancelled';

export type VocalSeparationJob = {
    id: string;
    status: VocalSeparationStatus;
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
    outputs: string[];
    error?: string;
};

export type VocalSeparationJobResponse = {
    enabled: true;
    job: VocalSeparationJob;
};

function buildApiUrl(path: string): string {
    const base = resolveApiBaseUrl();
    if (base.startsWith('/')) return `${base}${path}`;
    return new URL(path, base).toString();
}

async function parseError(response: Response, fallback: string): Promise<Error> {
    try {
        const body = (await response.json()) as { error?: string };
        return new Error(body.error || fallback);
    } catch {
        return new Error(fallback);
    }
}

export async function uploadVocalSeparation(
    file: File,
    rightsConfirmed: boolean,
): Promise<VocalSeparationJobResponse & { accessToken: string }> {
    const form = new FormData();
    form.append('file', file);
    form.append('rightsConfirmed', String(rightsConfirmed));
    const response = await fetch(buildApiUrl('/vocal-separation/jobs'), {
        method: 'POST',
        body: form,
        credentials: 'include',
    });
    if (!response.ok) throw await parseError(response, 'upload_failed');
    return (await response.json()) as VocalSeparationJobResponse & { accessToken: string };
}

export async function fetchVocalSeparationJob(
    jobId: string,
    accessToken: string,
): Promise<VocalSeparationJobResponse> {
    const response = await fetch(buildApiUrl(`/vocal-separation/jobs/${encodeURIComponent(jobId)}`), {
        headers: { 'x-vkara-job-token': accessToken },
        credentials: 'include',
    });
    if (!response.ok) throw await parseError(response, 'status_failed');
    return (await response.json()) as VocalSeparationJobResponse;
}

export async function fetchVocalSeparationTrack(
    jobId: string,
    accessToken: string,
    track: 'vocals' | 'accompaniment',
): Promise<Blob> {
    const response = await fetch(
        buildApiUrl(`/vocal-separation/jobs/${encodeURIComponent(jobId)}/audio/${track}`),
        {
            headers: { 'x-vkara-job-token': accessToken },
            credentials: 'include',
        },
    );
    if (!response.ok) throw await parseError(response, 'audio_failed');
    return response.blob();
}

export async function cancelVocalSeparation(
    jobId: string,
    accessToken: string,
): Promise<VocalSeparationJobResponse> {
    const response = await fetch(
        buildApiUrl(`/vocal-separation/jobs/${encodeURIComponent(jobId)}/cancel`),
        {
            method: 'POST',
            headers: { 'x-vkara-job-token': accessToken },
            credentials: 'include',
        },
    );
    if (!response.ok) throw await parseError(response, 'cancel_failed');
    return (await response.json()) as VocalSeparationJobResponse;
}
