#!/usr/bin/env bash
# Nightly Ignition backup (NFR-06, ADR-0009). Run from the deployment checkout:
#   BACKUP_REMOTE=ignition-offsite:production deploy/backup.sh
# Setup, schedule, and restore: docs/runbooks/backup-restore.md
set -euo pipefail
umask 077

: "${BACKUP_REMOTE:?Set BACKUP_REMOTE to the rclone destination, e.g. ignition-offsite:production}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/ignition-backups}"
LOCAL_KEEP_DAYS=7
REMOTE_KEEP_DAYS=30

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { log "another backup is running"; exit 1; }

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
incoming="$BACKUP_DIR/.incoming-$stamp"
mkdir "$incoming"
trap 'rm -rf "$incoming"' EXIT

# Database first: an uploads archive taken later can only hold extra files, never miss referenced ones.
log "dumping database"
docker compose exec -T postgres sh -ec \
  'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  > "$incoming/ignition-$stamp.dump"
docker compose exec -T postgres pg_restore --list < "$incoming/ignition-$stamp.dump" > /dev/null

log "archiving uploads"
docker compose exec -T api tar -C /app/uploads -cf - . > "$incoming/ignition-$stamp-uploads.tar"
tar -tf "$incoming/ignition-$stamp-uploads.tar" > /dev/null

(cd "$incoming" && sha256sum "ignition-$stamp.dump" "ignition-$stamp-uploads.tar" > "ignition-$stamp.sha256")
mv "$incoming"/ignition-"$stamp"* "$BACKUP_DIR"/

log "copying to $BACKUP_REMOTE"
rclone copy "$BACKUP_DIR" "$BACKUP_REMOTE" --include "ignition-$stamp*"
# Local prune before the remote one, so a remote delete failure can't fill the disk.
find "$BACKUP_DIR" -maxdepth 1 -name 'ignition-*' -mtime +"$((LOCAL_KEEP_DAYS - 1))" -delete
rclone delete "$BACKUP_REMOTE" --min-age "${REMOTE_KEEP_DAYS}d" --include 'ignition-*'

if [[ -n "${BACKUP_PING_URL:-}" ]]; then
  curl -fsS --max-time 10 "$BACKUP_PING_URL" > /dev/null || log "warning: backup monitor ping failed"
fi
log "backup $stamp done"
