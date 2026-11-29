#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ "$#" -ne 3 ] || [ "$3" != '--confirm-overwrite' ]; then
  printf 'Penggunaan: bash restore.sh backups/database-TIMESTAMP.sql backups/media-TIMESTAMP.tar.gz --confirm-overwrite\n' >&2
  exit 1
fi
test -f "$1"
test -f "$2"
printf 'Restore hanya untuk proyek menerimainfo; pastikan backup baru dibuat dan tidak ada upload aktif.\n'
docker compose stop frontend backend
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE"' < "$1"
docker compose run --rm --no-deps -T backend tar -C /app/data/media -xzf - < "$2"
docker compose up -d backend frontend
