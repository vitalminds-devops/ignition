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

dump="$incoming/ignition-$stamp.dump"
uploads="$incoming/ignition-$stamp-uploads.tar"

read_dump() {
  if [[ -n "${BACKUP_PGSERVICE:-}" ]]; then
    pg_restore "$@" "$dump"
  else
    docker compose exec -T postgres pg_restore "$@" < "$dump"
  fi
}

# Every storage key the dump refers to, one per line.
dumped_keys() {
  read_dump --data-only --schema=public --table=files --file=- | awk -F '\t' '
    /^COPY public\.files \(/ {
      columns = $0
      sub(/^[^(]*\(/, "", columns)
      sub(/\).*/, "", columns)
      count = split(columns, names, ", ")
      for (i = 1; i <= count; i++) {
        if (names[i] == "storage_key") original = i
        if (names[i] == "thumbnail_key") thumbnail = i
      }
      if (!original || !thumbnail) exit 1
      copying = found = 1
      next
    }
    $0 == "\\." { copying = 0 }
    copying { print $original; if ($thumbnail != "\\N") print $thumbnail }
    END { if (!found) exit 1 }
  '
}

# Files are written once under random keys, so copying them after the dump needs no
# downtime: later uploads are harmless extras, and the key check catches deletions.
archive_object_storage() {
  local files="$incoming/files" missing
  local ca=()
  # Only for this copy: --ca-cert replaces the system CAs that the off-site copy needs.
  if [[ -n "${BACKUP_UPLOADS_CA_CERT:-}" ]]; then ca=(--ca-cert "$BACKUP_UPLOADS_CA_CERT"); fi
  mkdir "$files"
  rclone copy "${ca[@]}" "$BACKUP_UPLOADS_SOURCE" "$files"

  dumped_keys | LC_ALL=C sort > "$incoming/expected"
  (cd "$files" && find . -type f) | sed 's|^\./||' | LC_ALL=C sort > "$incoming/copied"
  missing="$(LC_ALL=C comm -23 "$incoming/expected" "$incoming/copied")"
  if [[ -n "$missing" ]]; then
    log "$(wc -l <<< "$missing") file(s) in the database are missing from $BACKUP_UPLOADS_SOURCE:"
    head -n 20 <<< "$missing" >&2
    return 1
  fi
  tar -C "$files" -cf "$uploads" .
  rm -rf "$files"
}

log "dumping database"
if [[ -n "${BACKUP_PGSERVICE:-}" ]]; then
  PGSERVICE="$BACKUP_PGSERVICE" pg_dump --no-password --format=custom > "$dump"
else
  docker compose exec -T postgres sh -ec \
    'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
    > "$dump"
fi
read_dump --list > /dev/null

log "archiving uploads"
if [[ -n "${BACKUP_UPLOADS_SOURCE:-}" ]]; then
  archive_object_storage
else
  # Pause attachment writes and cleanup for a consistent database and uploads pair.
  docker compose run --rm --no-deps --no-build -T --entrypoint sh api -ec '
    if [ "$FILE_STORAGE_DRIVER" != filesystem ]; then
      echo "Set BACKUP_UPLOADS_SOURCE to back up object storage" >&2
      exit 1
    fi
    tar -C "$UPLOADS_DIR" -cf - .
  ' > "$uploads"
fi
tar -tf "$uploads" > /dev/null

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
