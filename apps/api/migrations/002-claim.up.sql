CREATE SCHEMA claim;
CREATE TABLE claim.schema_version (version integer PRIMARY KEY);
INSERT INTO claim.schema_version VALUES (1);
-- Numeración correlativa: un contador por año.
CREATE TABLE claim.counters (
  year integer PRIMARY KEY,
  last integer NOT NULL CHECK (last > 0)
);
-- Una fila por hoja de reclamación. No se borra: el libro se conserva.
CREATE TABLE claim.records (
  id uuid PRIMARY KEY,
  site_id text NOT NULL,
  year integer NOT NULL,
  sequence integer NOT NULL,
  key_hash text NOT NULL,
  body_hash text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  response text,
  responded_at timestamptz,
  -- Correos pendientes: la copia de la hoja y, después, la respuesta.
  mail_state text NOT NULL DEFAULT 'pending' CHECK (mail_state IN ('pending','sent','failed')),
  mail_attempts integer NOT NULL DEFAULT 0 CHECK (mail_attempts >= 0),
  mail_next_at timestamptz NOT NULL DEFAULT now(),
  response_mail_state text CHECK (response_mail_state IN ('pending','sent','failed')),
  UNIQUE(site_id, key_hash),
  UNIQUE(year, sequence)
);
CREATE INDEX records_mail_due ON claim.records(mail_next_at) WHERE mail_state = 'pending' OR response_mail_state = 'pending';
