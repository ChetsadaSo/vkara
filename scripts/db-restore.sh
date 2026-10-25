#!/usr/bin/env bash
set -euo pipefail

backup_path="${1:?Usage: DATABASE_URL=target postgres://... scripts/db-restore.sh backup.dump}"
: "${DATABASE_URL:?DATABASE_URL must point to a new or explicitly selected restore target}"

if [[ ! -f "$backup_path" ]]; then
    printf 'Backup file does not exist: %s\n' "$backup_path" >&2
    exit 1
fi

pg_restore \
    --format=custom \
    --no-owner \
    --exit-on-error \
    --single-transaction \
    --dbname="$DATABASE_URL" \
    "$backup_path"

printf 'Restored PostgreSQL backup into the selected target.\n'
