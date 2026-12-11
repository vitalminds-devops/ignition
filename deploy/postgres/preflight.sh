#!/usr/bin/env bash
# Run from the approved checkout using a PostgreSQL 15+ client.
set -euo pipefail
umask 077
: "${PGSERVICE:?Set PGSERVICE to the target read-only preflight connection}"
: "${REFERENCE_PGSERVICE:?Set REFERENCE_PGSERVICE to the disposable reference connection}"
expected_applied=${1:?Pass the expected number of applied migrations, e.g. 18}
if [[ ! $expected_applied =~ ^[1-9][0-9]*$ || $PGSERVICE == "$REFERENCE_PGSERVICE" ]]; then
  printf '%s\n' 'Use a positive applied count and distinct target and reference services' >&2
  exit 1
fi

cd "$(git rev-parse --show-toplevel)"
scratch=$(mktemp -d)
trap 'rm -f "$scratch/target.sql" "$scratch/reference.sql"; rmdir "$scratch"' EXIT

# Hash approved Git blobs, including Prisma's supported Windows line-ending variant.
paths=$(git ls-tree -r --name-only HEAD -- backend/prisma/migrations)
migrations=()
while IFS= read -r path; do
  [[ $path == */migration.sql ]] || continue
  name=${path%/migration.sql}
  name=${name##*/}
  [[ $name =~ ^[0-9]+_[a-z0-9_]+$ ]]
  lf=$(git show "HEAD:$path" | sha256sum)
  crlf=$(git show "HEAD:$path" | sed 's/$/\r/' | sha256sum)
  migrations+=("('$name','${lf%% *}','${crlf%% *}')")
done <<< "$paths"
(( expected_applied <= ${#migrations[@]} ))

identity_sql='SELECT current_database(), inet_server_addr(), inet_server_port()'
target=$(psql -X -w -At -v ON_ERROR_STOP=1 -c "$identity_sql")
reference=$(PGSERVICE="$REFERENCE_PGSERVICE" psql -X -w -At -v ON_ERROR_STOP=1 -c "$identity_sql")
if [[ $target == "$reference" ]]; then
  printf '%s\n' 'Reference and target resolve to the same database, address, and port' >&2
  exit 1
fi

(
  IFS=,
  printf 'BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;\nWITH expected(name, lf, crlf) AS (VALUES %s)\n' "${migrations[*]}"
  cat deploy/postgres/preflight.sql
) | psql -X -w -v ON_ERROR_STOP=1 -v "expected_applied=$expected_applied" -v "runtime_role=${RUNTIME_DB_ROLE:-ignition_app}"

# Use the same client for both dumps. PostgreSQL can add a random restrict token.
for source in target reference; do
  service=$PGSERVICE
  [[ $source == target ]] || service=$REFERENCE_PGSERVICE
  PGSERVICE="$service" pg_dump -w --schema-only --schema=public --no-owner --no-acl --no-comments |
    sed -E '/^-- Dumped (from|by) /d; /^\\(un)?restrict /d' > "$scratch/$source.sql"
done
diff -u "$scratch/reference.sql" "$scratch/target.sql"
