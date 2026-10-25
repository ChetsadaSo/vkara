import postgres, { type Sql } from 'postgres';

import { isPersistentUserDataEnabled } from '@vkara/env';

import { applyUserDataMigrations } from './migrations';
import { env } from '@/env';

export type UserDataDatabase = Sql;
type UserDataHealthDatabase = Pick<UserDataDatabase, 'unsafe'>;

export type UserDataDatabaseHealth = 'up' | 'down' | 'disabled';

const persistenceEnabled = isPersistentUserDataEnabled(env);

/** Null means the feature is deliberately disabled; callers must keep their local fallback. */
export const userDataDb: UserDataDatabase | null = persistenceEnabled
    ? postgres(env.DATABASE_URL as string, {
          max: env.VKARA_DATABASE_POOL_MAX,
          connect_timeout: 5,
          idle_timeout: 20,
          max_lifetime: 60 * 30,
          onnotice: () => undefined,
      })
    : null;

export function isUserDataDatabaseEnabled(): boolean {
    return userDataDb !== null;
}

export async function getUserDataDatabaseHealth(
    database: UserDataHealthDatabase | null = userDataDb,
): Promise<UserDataDatabaseHealth> {
    if (!database) {
        return 'disabled';
    }

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
        const deadline = new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('user data database ping timeout')), 2_000);
        });
        await Promise.race([database.unsafe('SELECT 1'), deadline]);
        return 'up';
    } catch {
        return 'down';
    } finally {
        if (timeout) clearTimeout(timeout);
    }
}

export async function initializeUserDataDatabase(): Promise<void> {
    if (!userDataDb) {
        return;
    }
    await applyUserDataMigrations(userDataDb);
}

export async function closeUserDataDatabase(): Promise<void> {
    if (!userDataDb) {
        return;
    }
    await userDataDb.end({ timeout: 5 });
}
