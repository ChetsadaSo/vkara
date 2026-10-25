import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

import { envSkipValidation, parseEnvFlagValue } from './base';

export function databaseEnv() {
    return createEnv({
        server: {
            /** PostgreSQL connection string. Optional until persistent guest data is enabled. */
            DATABASE_URL: z.string().min(1).optional(),
            VKARA_PERSISTENT_USER_DATA: z.string().optional(),
            VKARA_DATABASE_POOL_MAX: z.coerce.number().int().positive().max(50).default(10),
        },
        runtimeEnv: {
            DATABASE_URL: process.env.DATABASE_URL,
            VKARA_PERSISTENT_USER_DATA: process.env.VKARA_PERSISTENT_USER_DATA,
            VKARA_DATABASE_POOL_MAX: process.env.VKARA_DATABASE_POOL_MAX,
        },
        emptyStringAsUndefined: true,
        skipValidation: envSkipValidation(),
    });
}

export type PersistentUserDataConfig = {
    DATABASE_URL?: string;
    VKARA_PERSISTENT_USER_DATA?: string;
};

/** Persistence is opt-in so local/dev and the existing production stack remain unchanged. */
export function isPersistentUserDataEnabled(config: PersistentUserDataConfig): boolean {
    return (
        parseEnvFlagValue(config.VKARA_PERSISTENT_USER_DATA, false) &&
        Boolean(config.DATABASE_URL?.trim())
    );
}
