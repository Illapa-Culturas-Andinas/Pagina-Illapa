-- Roles de PostgreSQL de la plataforma (mínimo privilegio). Script idempotente para psql.
--
--   cms_owner     dueño del esquema: ejecuta las migraciones (DDL). La aplicación nunca lo usa.
--   cms_app       ejecución del CMS: solo lee y escribe datos, no puede cambiar el esquema.
--   cms_readonly  solo lectura, para respaldos (pg_dump) y consultas.
--
-- Docker lo ejecuta al crear el volumen de la base. Las contraseñas llegan por variables
-- de entorno (\getenv), nunca en este archivo. Volver a ejecutarlo con una variable
-- definida rota esa contraseña.
\set ON_ERROR_STOP on
\getenv owner_password DB_OWNER_PASSWORD
\getenv app_password DB_APP_PASSWORD
\getenv readonly_password DB_READONLY_PASSWORD

DO $roles$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['cms_owner', 'cms_app', 'cms_readonly'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    END IF;
    EXECUTE format('ALTER ROLE %I NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', r);
  END LOOP;
  EXECUTE 'ALTER ROLE cms_readonly SET default_transaction_read_only = on';
END
$roles$;

\if :{?owner_password}
ALTER ROLE cms_owner LOGIN PASSWORD :'owner_password';
\endif
\if :{?app_password}
ALTER ROLE cms_app LOGIN PASSWORD :'app_password';
\endif
\if :{?readonly_password}
ALTER ROLE cms_readonly LOGIN PASSWORD :'readonly_password';
\endif

-- El esquema pertenece al propietario; nadie más puede crear objetos en él.
SELECT format('ALTER DATABASE %I OWNER TO cms_owner', current_database()) \gexec
ALTER SCHEMA public OWNER TO cms_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO cms_app, cms_readonly;

-- Todo lo que el propietario cree (las migraciones) queda accesible así, sin más pasos:
ALTER DEFAULT PRIVILEGES FOR ROLE cms_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cms_app;
ALTER DEFAULT PRIVILEGES FOR ROLE cms_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO cms_app;
ALTER DEFAULT PRIVILEGES FOR ROLE cms_owner IN SCHEMA public GRANT SELECT ON TABLES TO cms_readonly;
ALTER DEFAULT PRIVILEGES FOR ROLE cms_owner IN SCHEMA public GRANT SELECT ON SEQUENCES TO cms_readonly;

-- Base propia de la API (consultas de la web), separada de la del CMS: cada servicio solo
-- puede conectarse a la suya.
\getenv api_password DB_API_PASSWORD
DO $api$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'inquiry_api') THEN CREATE ROLE inquiry_api NOLOGIN; END IF;
  ALTER ROLE inquiry_api NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
END
$api$;
\if :{?api_password}
ALTER ROLE inquiry_api LOGIN PASSWORD :'api_password';
\endif
SELECT 'CREATE DATABASE inquiry_api OWNER inquiry_api' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'inquiry_api') \gexec
REVOKE CONNECT ON DATABASE inquiry_api FROM PUBLIC;
GRANT CONNECT ON DATABASE inquiry_api TO inquiry_api;
SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO cms_owner, cms_app, cms_readonly', current_database()) \gexec
