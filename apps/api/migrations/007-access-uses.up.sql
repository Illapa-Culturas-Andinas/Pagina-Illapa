-- Quién del equipo creó la clave para su propio trabajo. Sin dueño, la clave es de una empresa o sistema.
ALTER TABLE access.keys ADD COLUMN owner_id text, ADD COLUMN owner_name text;
CREATE INDEX keys_owner ON access.keys (owner_id) WHERE owner_id IS NOT NULL;
-- Qué se hizo con cada clave, sumado por horas: así lo que ocupa no depende de cuánto se llame a la API.
CREATE TABLE access.uses (
  hour timestamptz NOT NULL,
  -- Vacío: la clave enviada no existe.
  key_id text NOT NULL,
  -- Huella de la dirección IP: sirve para contar orígenes, no para saber cuál es.
  origin text NOT NULL,
  action text NOT NULL,
  status smallint NOT NULL,
  requests integer NOT NULL DEFAULT 1,
  -- Elementos entregados (tours, páginas, leads).
  records integer NOT NULL DEFAULT 0,
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (hour, key_id, origin, action, status)
);
CREATE INDEX uses_last ON access.uses (last_at);
INSERT INTO access.schema_version VALUES (2);
