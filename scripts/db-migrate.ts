// The client is owned by the API workspace; keep the operator script dependency-free
// at the monorepo root.
import postgres from '../apps/api/node_modules/postgres';

import { applyUserDataMigrations } from '../apps/api/src/persistence/migrations';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run user-data migrations');
}

const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 5,
    onnotice: () => undefined,
});

try {
    await applyUserDataMigrations(sql);
    console.log('User-data migrations applied.');
} finally {
    await sql.end({ timeout: 5 });
}
