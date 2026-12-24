#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
DEST=/srv/study-os/backups
umask 077
tmp_db="$DEST/db/.study_os_prod-$STAMP.tmp"
tmp_up="$DEST/uploads/.uploads-$STAMP.tmp"
trap 'rm -f "$tmp_db" "$tmp_up"' EXIT
mysqldump --defaults-extra-file=/srv/study-os/shared/backup.cnf --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF study_os_prod | gzip -c > "$tmp_db"
tar -czf "$tmp_up" -C /srv/study-os/shared uploads
mv "$tmp_db" "$DEST/db/study_os_prod-$STAMP.sql.gz"
mv "$tmp_up" "$DEST/uploads/uploads-$STAMP.tar.gz"
( cd "$DEST" && sha256sum "db/study_os_prod-$STAMP.sql.gz" "uploads/uploads-$STAMP.tar.gz" > "backup-$STAMP.sha256" )
find "$DEST/db" -type f -name '*.sql.gz' -mtime +14 -delete
find "$DEST/uploads" -type f -name '*.tar.gz' -mtime +14 -delete
find "$DEST" -maxdepth 1 -type f -name 'backup-*.sha256' -mtime +14 -delete
echo "backup complete: $STAMP"
