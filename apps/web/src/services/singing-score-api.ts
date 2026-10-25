import type { ReferenceMelody } from '@vkara/singing-score';

import { resolveApiBaseUrl } from './client/api-client';

export type SingingScoreReferenceResponse = {
    enabled: boolean;
    supported: boolean;
    reference?: ReferenceMelody;
};

function buildApiUrl(path: string): string {
    const base = resolveApiBaseUrl();
    if (base.startsWith('/')) return `${base}${path}`;
    return new URL(path, base).toString();
}

export async function fetchSingingReference(videoId: string): Promise<SingingScoreReferenceResponse> {
    const response = await fetch(
        buildApiUrl(`/singing-score/reference/${encodeURIComponent(videoId)}`),
        { credentials: 'include' },
    );
    if (response.status === 404) return { enabled: false, supported: false };
    if (!response.ok) throw new Error('reference_failed');
    return (await response.json()) as SingingScoreReferenceResponse;
}
