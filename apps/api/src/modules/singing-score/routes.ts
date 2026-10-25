import { Elysia } from 'elysia';
import { getSingingScoreConfig, type SingingScoreConfig } from '@vkara/env';

import {
    loadReferenceCatalog,
    type ReferenceCatalog,
} from './reference-catalog';

export type SingingScoreRouteConfig = SingingScoreConfig;

export type SingingScoreRouteOptions = {
    config?: SingingScoreRouteConfig;
    catalog?: ReferenceCatalog;
};

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/u;

export function createSingingScoreElysia(options: SingingScoreRouteOptions = {}) {
    const config = options.config ?? getSingingScoreConfig({});
    if (!config.enabled) {
        return new Elysia({ name: 'singing-score' });
    }

    const catalogPromise = options.catalog
        ? Promise.resolve(options.catalog)
        : loadReferenceCatalog(config.catalogPath, config);

    return new Elysia({ name: 'singing-score' }).get(
        '/singing-score/reference/:videoId',
        async ({ params, set }) => {
            if (!VIDEO_ID_PATTERN.test(params.videoId)) {
                set.status = 404;
                return { enabled: true, supported: false };
            }

            const reference = (await catalogPromise).get(params.videoId);
            return reference
                ? { enabled: true, supported: true, reference }
                : { enabled: true, supported: false };
        },
    );
}
