#!/usr/bin/env bash
# Tests backup.sh with stubbed tools. Needs no server, database, or Docker daemon.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/minio/RECEIPT" "$work/volume"
export WORK="$work" PATH="$work/bin:$PATH"

stub() { { echo '#!/usr/bin/env bash'; cat; } > "$work/bin/$1"; chmod +x "$work/bin/$1"; }
stub flock <<< 'exit 0'
stub pg_dump <<< 'echo "service=$PGSERVICE"'
stub curl <<< 'touch "$CASE/pinged"'
stub pg_restore <<'STUB'
[[ " $* " == *" --list "* ]] && exit 0
printf 'SET x = 1;\n\nCOPY public.files (id, category, storage_key, thumbnail_key, original_name) FROM stdin;\n'
printf '1\tRECEIPT\tRECEIPT/a\tRECEIPT/a.jpg\tone.jpg\n2\tRECEIPT\tRECEIPT/b\t\\N\ttwo.pdf\n\\.\n'
STUB
stub docker <<'STUB'
echo "$*" >> "$CASE/docker"
case "$*" in
  *"--entrypoint sh api"*) tar -C "$WORK/volume" -cf - . ;;
  *) cat > /dev/null; echo dump ;;
esac
STUB
stub rclone <<'STUB'
echo "$*" >> "$CASE/rclone"
[[ "$1" == copy ]] || exit 0
shift
if [[ "$1" == --ca-cert ]]; then shift 2; fi
if [[ "$1" == minio:uploads ]]; then
  cp -R "$WORK/minio/." "$2"
else
  mkdir -p "$CASE/offsite"
  cp "$1"/ignition-* "$CASE/offsite"
fi
STUB

fail() { echo "FAIL: $*" >&2; exit 1; }
run() { # run <case> [VAR=value...]
  export CASE="$work/$1"
  mkdir "$CASE" || fail "duplicate case name"
  env BACKUP_REMOTE=offsite:test BACKUP_DIR="$CASE/local" BACKUP_PING_URL=https://ping.invalid \
    "${@:2}" bash deploy/backup.sh < /dev/null 2> "$CASE/log"
}
minio=(BACKUP_PGSERVICE=backup BACKUP_UPLOADS_SOURCE=minio:uploads BACKUP_UPLOADS_CA_CERT=/ca.crt)

echo a > "$work/minio/RECEIPT/a"
echo a > "$work/minio/RECEIPT/a.jpg"
echo b > "$work/minio/RECEIPT/b"
echo later > "$work/minio/RECEIPT/uploaded-after-dump"
run object-storage "${minio[@]}" || fail "MinIO backup: $(cat "$CASE/log")"
(cd "$CASE/offsite" && sha256sum --quiet -c ./*.sha256) || fail "off-site checksums"
tar -tf "$CASE"/offsite/*-uploads.tar | grep -qx './RECEIPT/a.jpg' || fail "archive must hold bare storage keys"
[[ -e "$CASE/pinged" ]] || fail "success must ping the monitor"
[[ ! -e "$CASE/docker" ]] || fail "MinIO with external PostgreSQL must not use Docker"
[[ "$(grep -c -- --ca-cert "$CASE/rclone")" == 1 ]] || fail "CA must apply to the MinIO copy only"
[[ -z "$(find "$CASE/local" -name '.incoming-*')" ]] || fail "staging folder must be removed"

rm "$work/minio/RECEIPT/a.jpg"
if run missing "${minio[@]}"; then fail "a missing file must fail the backup"; fi
grep -qx 'RECEIPT/a.jpg' "$CASE/log" || fail "the log must name the missing file"
[[ ! -e "$CASE/pinged" && ! -e "$CASE/offsite" ]] || fail "an incomplete set must not be copied or pinged"

echo v > "$work/volume/kept"
run docker-volume || fail "Docker volume backup: $(cat "$CASE/log")"
tar -tf "$CASE"/offsite/*-uploads.tar | grep -qx './kept' || fail "volume archive"
[[ -e "$CASE/pinged" ]] || fail "volume success must ping the monitor"

echo "backup.sh tests passed"
