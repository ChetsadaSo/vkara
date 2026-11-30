import { NextResponse } from 'next/server';

const DEFAULT_UPSTREAM = 'https://music.surerod.com';
const ALLOWED_PATHS = new Set(['brave/status', 'queue']);

type RouteContext = {
    params: Promise<{ path?: string[] }>;
};

function upstreamBaseUrl(): string {
    return (process.env.NEXT_PUBLIC_VKARA_CAR_MUSIC_API_URL?.trim() || DEFAULT_UPSTREAM).replace(
        /\/+$/,
        '',
    );
}

async function proxyMusicRequest(request: Request, context: RouteContext) {
    const path = (await context.params).path?.join('/') ?? '';
    if (!ALLOWED_PATHS.has(path)) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const headers = new Headers({ accept: 'application/json' });
    const contentType = request.headers.get('content-type');
    if (contentType) headers.set('content-type', contentType);

    const response = await fetch(`${upstreamBaseUrl()}/api/music/${path}`, {
        method: request.method,
        headers,
        body: request.method === 'POST' ? await request.text() : undefined,
        cache: 'no-store',
    });

    const responseHeaders = new Headers();
    const responseContentType = response.headers.get('content-type');
    if (responseContentType) responseHeaders.set('content-type', responseContentType);
    responseHeaders.set('cache-control', 'no-store');

    return new Response(response.body, {
        status: response.status,
        headers: responseHeaders,
    });
}

export async function GET(request: Request, context: RouteContext) {
    return proxyMusicRequest(request, context);
}

export async function POST(request: Request, context: RouteContext) {
    return proxyMusicRequest(request, context);
}
