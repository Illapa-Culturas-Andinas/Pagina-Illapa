-- Roles de PostgreSQL de la plataforma (mínimo privilegio). Script idempotente para psql.
--
--   illapa_owner     dueño del esquema: ejecuta las migraciones (DDL). La aplicación nunca lo usa.
--   illapa_app       ejecución del CMS: solo lee y escribe datos, no puede cambiar el esquema.
--   illapa_readonly  solo lectura, para respaldos (pg_dump) y consultas.
--
-- Docker lo ejecuta al crear el volumen de la base. Las contraseñas llegan por variables
-- de entorno (\getenv), nunca en este archivo. Volver a ejecutarlo con una variable
-- definida rota esa contraseña.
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
    EXECUTE format('ALTER ROLE %I NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', r);
  END LOOP;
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

-- El esquema pertenece al propietario; nadie más puede crear objetos en él.
SELECT format('ALTER DATABASE %I OWNER TO illapa_owner', current_database()) \gexec
ALTER SCHEMA public OWNER TO illapa_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO illapa_app, illapa_readonly;

-- Todo lo que el propietario cree (las migraciones) queda accesible así, sin más pasos:
ALTER DEFAULT PRIVILEGES FOR ROLE illapa_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO illapa_app;
ALTER DEFAULT PRIVILEGES FOR ROLE illapa_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO illapa_app;
ALTER DEFAULT PRIVILEGES FOR ROLE illapa_owner IN SCHEMA public GRANT SELECT ON TABLES TO illapa_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE illapa_owner IN SCHEMA public GRANT SELECT ON SEQUENCES TO illapa_readonly;

-- Base propia de la API (consultas de la web), separada de la del CMS: cada servicio solo
-- puede conectarse a la suya.
\getenv api_password ILLAPA_DB_API_PASSWORD
DO $api$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_api') THEN CREATE ROLE illapa_api NOLOGIN; END IF;
  ALTER ROLE illapa_api NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END
$api$;
\if :{?api_password}
ALTER ROLE illapa_api LOGIN PASSWORD :'api_password';
\endif
SELECT 'CREATE DATABASE illapa_api OWNER illapa_api' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'illapa_api') \gexec
REVOKE CONNECT ON DATABASE illapa_api FROM PUBLIC;
GRANT CONNECT ON DATABASE illapa_api TO illapa_api;
SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO illapa_owner, illapa_app, illapa_readonly', current_database()) \gexec
