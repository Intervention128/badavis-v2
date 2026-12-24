#!/bin/sh
# Development only: a second database for `pnpm test`, so tests never touch your dev data.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'EOSQL'
CREATE DATABASE badavis_test OWNER badavis_owner;
EOSQL
