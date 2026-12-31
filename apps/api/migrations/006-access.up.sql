CREATE SCHEMA access;
CREATE TABLE access.schema_version (version integer PRIMARY KEY);
INSERT INTO access.schema_version VALUES (1);
-- Claves con las que otros sistemas usan la API. De cada una se guarda la huella, nunca su valor.
CREATE TABLE access.keys (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{12}$'),
  secret_hash text NOT NULL,
  name text NOT NULL,
  scopes text[] NOT NULL CHECK (cardinality(scopes) > 0),
  -- Mercados que abarca; vacío (NULL), todos.
  sites text[] CHECK (cardinality(sites) > 0),
  test boolean NOT NULL,
  rate_limit integer NOT NULL CHECK (rate_limit > 0),
  -- Cuentas del panel que la crearon y la anularon.
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_by text,
  revoked_at timestamptz,
  last_used_at timestamptz
);
