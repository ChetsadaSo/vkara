export type FlagScope = 'api' | 'web' | 'both';

export type FlagDoc = {
    name: string;
    default: string | boolean | number;
    scope: FlagScope;
    description: string;
};

/** Boolean `VKARA_*` feature flags — keep in sync with zod schemas and `.env.example`. */
export const FLAG_DOCS = [
    {
        name: 'VKARA_EMBED_PREFILTER_AT_LIST',
        default: true,
        scope: 'api',
        description:
            'When enabled, filter non-embeddable videos from search/related/playlist preview lists.',
    },
    {
        name: 'VKARA_AIO',
        default: false,
        scope: 'web',
        description: 'All-in-one deploy: skip legacy locale redirect middleware when set to 1.',
    },
    {
        name: 'VKARA_EXPERIMENTS',
        default: false,
        scope: 'both',
        description:
            'Enable experimental features (TikTok provider API, Experiments section in Settings).',
    },
    {
        name: 'VKARA_TLS_INSECURE',
        default: false,
        scope: 'api',
        description:
            'Disable TLS certificate verification for outbound YouTube HTTPS fetches (dev/WSL only).',
    },
    {
        name: 'VKARA_VOCAL_SEPARATION',
        default: false,
        scope: 'api',
        description:
            'Enable the opt-in local audio vocal-separation upload and Redis job API; keep off unless a private worker is ready.',
    },
    {
        name: 'NEXT_PUBLIC_VKARA_VOCAL_SEPARATION',
        default: false,
        scope: 'web',
        description: 'Show the local audio vocal-separation panel in device settings.',
    },
    {
        name: 'VKARA_SINGING_SCORE',
        default: false,
        scope: 'api',
        description:
            'Enable the opt-in reference-melody lookup for browser-local singing scores.',
    },
    {
        name: 'NEXT_PUBLIC_VKARA_SINGING_SCORE',
        default: false,
        scope: 'web',
        description: 'Show the browser-local singing score panel in device settings.',
    },
] as const satisfies readonly FlagDoc[];

/** Non-boolean `VKARA_*` tunables (numeric config) — keep in sync with zod schemas and `.env.example`. */
export const VKARA_TUNABLE_DOCS = [
    {
        name: 'VKARA_EMBED_CACHE_TTL_SECONDS',
        default: 2_592_000,
        scope: 'api',
        description:
            'Redis TTL (seconds) for confirmed youtube-embed:v2:{videoId} playability cache entries (default 30 days).',
    },
    {
        name: 'VKARA_TIKTOK_SEARCH_SESSION_TTL_SECONDS',
        default: 600,
        scope: 'api',
        description: 'TikTok search device session idle TTL in seconds (default 10 minutes).',
    },
    {
        name: 'VKARA_TIKTOK_SEARCH_PAGE_SIZE',
        default: 12,
        scope: 'api',
        description: 'TikTok search items returned per API page.',
    },
    {
        name: 'VKARA_TIKTOK_SEARCH_MAX_DEVICE_SESSIONS',
        default: 32,
        scope: 'api',
        description: 'Maximum concurrent TikTok search sessions (one slot per deviceId).',
    },
    {
        name: 'VKARA_VOCAL_MAX_UPLOAD_BYTES',
        default: 104_857_600,
        scope: 'api',
        description: 'Maximum size of one rights-confirmed local audio upload (default 100 MiB).',
    },
    {
        name: 'VKARA_VOCAL_JOB_TTL_SECONDS',
        default: 86_400,
        scope: 'api',
        description: 'Retention time for vocal-separation job state and files (default 24 hours).',
    },
    {
        name: 'VKARA_VOCAL_MAX_ACTIVE_JOBS',
        default: 2,
        scope: 'api',
        description: 'Maximum queued or processing vocal-separation jobs per device key.',
    },
    {
        name: 'VKARA_VOCAL_MAX_STORAGE_BYTES',
        default: 524_288_000,
        scope: 'api',
        description: 'Approximate input storage budget per device key (default 500 MiB).',
    },
    {
        name: 'VKARA_VOCAL_STORAGE_DIR',
        default: '/data/vkara-vocal',
        scope: 'api',
        description: 'Private shared directory used by the API and optional vocal worker.',
    },
    {
        name: 'VKARA_SINGING_REFERENCE_CATALOG_PATH',
        default: '',
        scope: 'api',
        description: 'Absolute private JSON catalog path for rights-confirmed reference melodies.',
    },
    {
        name: 'VKARA_SINGING_MAX_REFERENCE_NOTES',
        default: 2_000,
        scope: 'api',
        description: 'Maximum notes allowed in one reference melody.',
    },
    {
        name: 'VKARA_SINGING_MAX_REFERENCE_DURATION_MS',
        default: 900_000,
        scope: 'api',
        description: 'Maximum duration in milliseconds for one reference melody.',
    },
] as const satisfies readonly FlagDoc[];

/** All documented `VKARA_*` keys (flags + tunables) for env examples and tooling. */
export const VKARA_ENV_DOCS = [...FLAG_DOCS, ...VKARA_TUNABLE_DOCS] as const;

/** Embed env var names (boolean flag + Redis TTL). Values come from `embedEnv()` / validated `env`. */
export const VkaraEmbedEnv = {
    PREFILTER_AT_LIST: 'VKARA_EMBED_PREFILTER_AT_LIST',
    CACHE_TTL_SECONDS: 'VKARA_EMBED_CACHE_TTL_SECONDS',
} as const;
