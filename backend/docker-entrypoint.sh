#!/bin/sh
set -e

if [ "${AWS_EMULATOR_INIT:-false}" = "true" ] && [ -n "${AWS_ENDPOINT_URL:-}" ]; then
  node scripts/init-aws-emulator.js
fi

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  node scripts/migrate-with-auth.js
fi

exec node "${SERVICE_ENTRYPOINT:-dist/src/main-catalog.js}"
