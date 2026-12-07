#!/usr/bin/env bash
# Canonical data evidence for the ephemeral PostgreSQL recovery rehearsals.
# pg_dump text order is not stable after restoring cyclic foreign keys. Hash
# each table's JSON rows in content order, including duplicates and empty
# tables, and the sequence state restored by pg_dump (last_value/is_called).
# No row data or credential hashes leave the PostgreSQL process.
database_data_hash() {
  docker exec -i "${POSTGRES_SERVICE_ID:?}" psql -X -qAt -U illapa -d "$1" -v ON_ERROR_STOP=1 <<'SQL' | sha256sum | cut -d' ' -f1
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT format(
  'SELECT jsonb_build_object(''table'', %L, ''count'', count(*), ''sha256'', encode(sha256(convert_to(coalesce(string_agg(row_hash, '''' ORDER BY row_hash COLLATE "C"), ''''), ''UTF8'')), ''hex''))::text FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, ''UTF8'')), ''hex'') AS row_hash FROM %I.%I t) rows',
  n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p')
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
SELECT format('SELECT jsonb_build_object(''sequence'', %L, ''last_value'', last_value::text, ''is_called'', is_called)::text FROM %I.%I',
  n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='S'
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
COMMIT;
SQL
}
