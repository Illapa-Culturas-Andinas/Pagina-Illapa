CREATE SCHEMA limits;
CREATE TABLE limits.schema_version (version integer PRIMARY KEY);
INSERT INTO limits.schema_version VALUES (1);
-- Ventanas de los límites de peticiones, compartidas por todas las réplicas. La clave nunca es un dato
-- personal: es una huella o un identificador interno. UNLOGGED: si el servidor cae se vacía, y no importa.
CREATE UNLOGGED TABLE limits.windows (
  key text PRIMARY KEY,
  count integer NOT NULL,
  until timestamptz NOT NULL
);
CREATE INDEX windows_until ON limits.windows(until);
