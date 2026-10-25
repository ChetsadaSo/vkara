#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

backup_path="${1:-backups/vkara-user-data-$(date -u +%Y%m%dT%H%M%SZ).dump}"
mkdir -p "$(dirname "$backup_path")"
umask 077

pg_dump \
    --format=custom \
    --no-owner \
    --file="$backup_path" \
    "$DATABASE_URL"

printf 'Created PostgreSQL backup at %s\n' "$backup_path"
