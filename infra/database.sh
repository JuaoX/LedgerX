#!/bin/sh
(
set -eu
export LEDGER_PASSWORD="$(cat /run/db/spring.datasource.password)"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv secret LEDGER_PASSWORD
CREATE ROLE ledger_app LOGIN PASSWORD :'secret';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
unset LEDGER_PASSWORD
)
