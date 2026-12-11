#!/usr/bin/env bash
# Configuration regression test. Uses only placeholder values and needs no daemon.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if command -v docker >/dev/null; then
  compose=(docker compose)
else
  compose=(docker-compose)
fi
compose+=(--env-file deploy/.env.example -f docker-compose.yml)

assert_config() {
  node -e '
    const assert = require("node:assert/strict");
    const model = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const bundled = process.argv[1] === "bundled";
    assert.equal(Boolean(model.services.postgres), bundled);
    assert.equal(Boolean(model.volumes["postgres-data"]), bundled);
    for (const name of ["api", "migrate"]) {
      const dependency = model.services[name].depends_on?.postgres;
      assert.equal(dependency?.condition, bundled ? "service_healthy" : undefined);
    }
    assert.equal(model.services.api.environment.FILE_STORAGE_DRIVER, "s3");
    assert.equal(model.services.api.environment.S3_PREFIX, "test-prefix");
    assert.equal(model.services.api.environment.MIGRATION_DATABASE_URL, undefined);
    assert.equal(model.services.migrate.environment.S3_ACCESS_KEY_ID, undefined);
    assert.equal(model.services.postgres?.ports, undefined);
  ' "$1"
}

export FILE_STORAGE_DRIVER=s3 S3_PREFIX=test-prefix
unset POSTGRES_PASSWORD POSTGRES_APP_PASSWORD
"${compose[@]}" --profile tools config --format json | assert_config external
POSTGRES_PASSWORD=test-owner POSTGRES_APP_PASSWORD=test-runtime \
  "${compose[@]}" -f docker-compose.postgres.yml --profile tools config --format json | assert_config bundled
