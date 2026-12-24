#!/bin/sh
# Runs once, when the database volume is created (docker-entrypoint-initdb.d), as the superuser.
# Creates the role that owns the BADAVIS database and runs migrations. It is not a superuser:
# it cannot run shell commands or read files on the database server, and cannot bypass RLS.
# CREATEROLE only lets it create and manage roles it made itself (Postgres 16+): badavis_app.
set -eu

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v owner_password="$DB_OWNER_PASSWORD" -v db_name="$POSTGRES_DB" <<'EOSQL'
CREATE ROLE badavis_owner WITH LOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOBYPASSRLS PASSWORD :'owner_password';
-- Owning the database also makes it the owner of the public schema (pg_database_owner).
ALTER DATABASE :"db_name" OWNER TO badavis_owner;
EOSQL
