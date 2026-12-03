-- Illapa CMS · PostgreSQL role separation (TER-34). Idempotent psql 15+ script.
--
-- Run as a cluster administrator (superuser, or a role with CREATEROLE that can
-- SET ROLE illapa_owner and change object owners), connected to the CMS database:
--
--   ILLAPA_DB_OWNER_PASSWORD=... ILLAPA_DB_APP_PASSWORD=... ILLAPA_DB_READONLY_PASSWORD=... \
--     psql "<admin connection to the CMS database>" -v ON_ERROR_STOP=1 -f infrastructure/database/roles.sql
--
-- Passwords are read from the environment with \getenv, never from this file or
-- the command line. An unset variable leaves that role's login and password as
-- they are (rotation = run again with only the new password set). See
-- docs/security/DATABASE_ROLES.md for the matrix, upgrade, rotation and rollback.
--
--   illapa_owner     owns the schema and runs migrations (DDL). Never used by the app.
--   illapa_app       runtime of the CMS: DML only, restricted on evidence tables.
--   illapa_readonly  SELECT only (backups with pg_dump, audit queries).
\set ON_ERROR_STOP on
\getenv owner_password ILLAPA_DB_OWNER_PASSWORD
\getenv app_password ILLAPA_DB_APP_PASSWORD
\getenv readonly_password ILLAPA_DB_READONLY_PASSWORD

DO $roles$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['illapa_owner', 'illapa_app', 'illapa_readonly'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
    -- None of them may bypass row checks, create roles/databases or replicate.
    EXECUTE format('ALTER ROLE %I NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', r);
  END LOOP;
  -- No role may act as another (a member could SET ROLE to the owner).
  IF pg_has_role('illapa_app', 'illapa_owner', 'MEMBER') OR pg_has_role('illapa_readonly', 'illapa_owner', 'MEMBER')
      OR pg_has_role('illapa_readonly', 'illapa_app', 'MEMBER') OR pg_has_role('illapa_app', 'illapa_readonly', 'MEMBER') THEN
    RAISE EXCEPTION 'Illapa roles must not be members of each other; revoke the memberships before provisioning';
  END IF;
  -- Defence in depth for backups and audits: the read role cannot write even if granted.
  EXECUTE 'ALTER ROLE illapa_readonly SET default_transaction_read_only = on';
END
$roles$;

\if :{?owner_password}
ALTER ROLE illapa_owner LOGIN PASSWORD :'owner_password';
\endif
\if :{?app_password}
ALTER ROLE illapa_app LOGIN PASSWORD :'app_password';
\endif
\if :{?readonly_password}
ALTER ROLE illapa_readonly LOGIN PASSWORD :'readonly_password';
\endif

-- The database and every object of the public and illapa_vault schemas belong to
-- illapa_owner. Sequences owned by a column follow their table; array/row types
-- follow theirs. illapa_vault holds the application attestation key (TER-34).
SELECT format('ALTER DATABASE %I OWNER TO illapa_owner', current_database())
  WHERE (SELECT datdba FROM pg_database WHERE datname = current_database()) <> 'illapa_owner'::regrole \gexec
SELECT format('ALTER %s %I.%I OWNER TO illapa_owner',
    CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, n.nspname, c.relname)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'illapa_vault') AND c.relkind IN ('r', 'p', 'v', 'm', 'S') AND c.relowner <> 'illapa_owner'::regrole
    AND NOT (c.relkind = 'S' AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
      AND d.objid = c.oid AND d.deptype IN ('a', 'i')))
  ORDER BY c.relkind DESC, c.relname \gexec
SELECT format('ALTER TYPE public.%I OWNER TO illapa_owner', t.typname)
  FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd') AND t.typowner <> 'illapa_owner'::regrole \gexec
SELECT format('ALTER ROUTINE %s OWNER TO illapa_owner', p.oid::regprocedure)
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proowner <> 'illapa_owner'::regrole \gexec
SELECT 'ALTER SCHEMA public OWNER TO illapa_owner'
  WHERE (SELECT nspowner FROM pg_namespace WHERE nspname = 'public') NOT IN ('illapa_owner'::regrole, 'pg_database_owner'::regrole) \gexec
SELECT 'ALTER SCHEMA illapa_vault OWNER TO illapa_owner'
  WHERE (SELECT nspowner FROM pg_namespace WHERE nspname = 'illapa_vault') <> 'illapa_owner'::regrole \gexec

-- The matrix itself lives in the schema (migration 20261127_100001_db_authority)
-- so that migrations and restores apply exactly the same grants.
SET ROLE illapa_owner;
SELECT to_regprocedure('public.illapa_apply_privileges()') IS NOT NULL AS illapa_migrated \gset
\if :illapa_migrated
SELECT public.illapa_apply_privileges();
\else
\echo 'Schema not migrated yet: run the migrations as illapa_owner; they apply the role matrix.'
\endif
-- The application attestation key is installed separately, after the migrations
-- and after every restore, by the schema owner: pnpm --filter @illapa/cms attestation:key.
RESET ROLE;
