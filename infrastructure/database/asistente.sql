-- Base y rol propios del asistente de contenidos (repositorio Illapa-agent), en el mismo PostgreSQL.
-- Como la API: el asistente solo puede conectarse a su base y no lee la del CMS. Idempotente; lo
-- ejecuta el servicio `assistant-db` de infrastructure/release/compose.asistente.yaml en cada arranque.
-- La contraseña llega por variable de entorno (\getenv), nunca en este archivo.
\set ON_ERROR_STOP on
\getenv agent_password DB_AGENT_PASSWORD

DO $agent$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_agent') THEN CREATE ROLE illapa_agent NOLOGIN; END IF;
  ALTER ROLE illapa_agent NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END
$agent$;
\if :{?agent_password}
ALTER ROLE illapa_agent LOGIN PASSWORD :'agent_password';
\endif
SELECT 'CREATE DATABASE illapa_agent OWNER illapa_agent' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'illapa_agent') \gexec
REVOKE CONNECT ON DATABASE illapa_agent FROM PUBLIC;
GRANT CONNECT ON DATABASE illapa_agent TO illapa_agent;

\connect illapa_agent
ALTER SCHEMA public OWNER TO illapa_agent;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
