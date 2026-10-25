import { createEnv } from '@t3-oss/env-core';
import {
    embedEnv,
    databaseEnv,
    envSkipValidation,
    experimentsEnv,
    loggerEnv,
    playwrightProxyEnv,
    redisEnv,
    sentryServerEnv,
    serverEnv,
    tlsEnv,
} from '@vkara/env';

export const env = createEnv({
    extends: [
        embedEnv(),
        databaseEnv(),
        experimentsEnv(),
        playwrightProxyEnv(),
        redisEnv(),
        sentryServerEnv(),
        serverEnv(),
        tlsEnv(),
        loggerEnv(),
    ],
    server: {},
    runtimeEnv: process.env,
    emptyStringAsUndefined: true,
    skipValidation: envSkipValidation(),
});
