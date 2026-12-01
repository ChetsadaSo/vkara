import { NextResponse } from 'next/server';

const DEFAULT_UPSTREAM = 'https://music.surerod.com';
const DEFAULT_WHEP_UPSTREAM = 'https://rtc.surerod.com';
const ALLOWED_PATHS = new Set(['brave/status', 'queue', 'listeners/heartbeat', 'votes']);

type RouteContext = {
    params: Promise<{ path?: string[] }>;
};

function upstreamBaseUrl(): string {
    return (process.env.NEXT_PUBLIC_VKARA_CAR_MUSIC_API_URL?.trim() || DEFAULT_UPSTREAM).replace(
        /\/+$/,
        '',
    );
}

function whepUpstreamUrl(path: string): URL | null {
    if (path !== 'whep' && !path.startsWith('whep/')) return null;
    const suffix = path === 'whep' ? '' : `/${path.slice('whep/'.length)}`;
    return new URL(`/room/whep${suffix}`, DEFAULT_WHEP_UPSTREAM);
}

function rewriteWhepLocation(location: string): string | null {
    try {
        const upstream = new URL(location, DEFAULT_WHEP_UPSTREAM);
        const proxyPath = '/api/music-bridge/whep';
        const upstreamPath = '/room/whep';
        const isProxyPath = upstream.pathname.startsWith(proxyPath);
        const isUpstreamPath = upstream.pathname.startsWith(upstreamPath);
        if (!isProxyPath && !isUpstreamPath) return null;

        const prefix = isProxyPath ? proxyPath : upstreamPath;
        const suffix = upstream.pathname.slice(prefix.length) + upstream.search;
        // Keep this relative: the request URL can be the internal localhost
        // origin behind Cloudflare Tunnel, which must never reach the browser.
        return `/api/music-bridge/whep${suffix}`;
    } catch {
        return null;
    }
}

async function proxyWhepRequest(request: Request, path: string): Promise<Response> {
    const upstreamUrl = whepUpstreamUrl(path);
    if (!upstreamUrl) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const headers = new Headers();
    for (const name of ['accept', 'content-type', 'if-match']) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
    }

    const response = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body: request.method === 'POST' ? await request.text() : undefined,
        cache: 'no-store',
    });

    const responseHeaders = new Headers();
    for (const name of ['content-type', 'cache-control', 'etag']) {
        const value = response.headers.get(name);
        if (value) responseHeaders.set(name, value);
    }
    const location = response.headers.get('location');
    const rewrittenLocation = location ? rewriteWhepLocation(location) : null;
    if (rewrittenLocation) responseHeaders.set('location', rewrittenLocation);

    return new Response(response.body, {
        status: response.status,
        headers: responseHeaders,
    });
}

async function proxyMusicRequest(request: Request, context: RouteContext) {
    const path = (await context.params).path?.join('/') ?? '';
    if (path === 'whep' || path.startsWith('whep/')) {
        return proxyWhepRequest(request, path);
    }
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

export async function DELETE(request: Request, context: RouteContext) {
    return proxyMusicRequest(request, context);
}
