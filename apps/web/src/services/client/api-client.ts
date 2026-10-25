import { resolveUrl } from '@vkara/room';

import { env } from '@/env';

const DEFAULT_API_URL = 'http://localhost:8000';

/** Resolve REST API origin; optional override falls back to `NEXT_PUBLIC_API_URL`. */
export function resolveApiBaseUrl(override?: string | null): string {
    const base = override?.trim() || env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;
    return resolveUrl(base);
}

const API_URL = resolveApiBaseUrl();

function buildApiUrl(path: string, baseUrl?: string | null): string {
    const apiUrl = baseUrl !== undefined ? resolveApiBaseUrl(baseUrl) : API_URL;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    if (apiUrl.startsWith('/')) {
        return `${apiUrl}${normalizedPath}`;
    }
    return new URL(path, apiUrl).toString();
}

type JsonRecord = Record<string, unknown>;

type ApiRequestMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST';

export type ApiPostOptions = {
    /** When set, use this origin instead of `NEXT_PUBLIC_API_URL` (empty → default API). */
    baseUrl?: string | null;
};

export type ApiRequestOptions = ApiPostOptions;

async function apiRequest<TResponse, TBody extends JsonRecord | undefined = undefined>(
    method: ApiRequestMethod,
    path: string,
    body?: TBody,
    signal?: AbortSignal,
    options?: ApiRequestOptions,
): Promise<TResponse> {
    const url = buildApiUrl(path, options?.baseUrl);
    const response = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'include',
        signal,
    });

    if (!response.ok) {
        throw new Error(`API request failed (${response.status}) for ${path}`);
    }

    return (await response.json()) as TResponse;
}

export async function apiPost<TResponse, TBody extends JsonRecord = JsonRecord>(
    path: string,
    body: TBody,
    signal?: AbortSignal,
    options?: ApiPostOptions,
): Promise<TResponse> {
    return apiRequest<TResponse, TBody>('POST', path, body, signal, options);
}

export function apiGet<TResponse>(
    path: string,
    signal?: AbortSignal,
    options?: ApiRequestOptions,
): Promise<TResponse> {
    return apiRequest<TResponse>('GET', path, undefined, signal, options);
}

export function apiPatch<TResponse, TBody extends JsonRecord = JsonRecord>(
    path: string,
    body: TBody,
    signal?: AbortSignal,
    options?: ApiRequestOptions,
): Promise<TResponse> {
    return apiRequest<TResponse, TBody>('PATCH', path, body, signal, options);
}

export function apiDelete<TResponse>(
    path: string,
    signal?: AbortSignal,
    options?: ApiRequestOptions,
): Promise<TResponse> {
    return apiRequest<TResponse>('DELETE', path, undefined, signal, options);
}
