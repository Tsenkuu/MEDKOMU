#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
mkdir -p backups
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump --single-transaction --no-tablespaces -u"$MYSQL_USER" "$MYSQL_DATABASE"' > "backups/database-$stamp.sql"
docker compose exec -T backend tar -C /app/data/media -czf - . > "backups/media-$stamp.tar.gz"
printf 'Backup dibuat: %s\n' "$stamp"
printf 'Simpan .env secara terpisah dan terenkripsi; ENCRYPTION_KEY diperlukan untuk pemulihan token.\n'
