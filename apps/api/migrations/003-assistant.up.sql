CREATE SCHEMA assistant;
CREATE TABLE assistant.schema_version (version integer PRIMARY KEY);
INSERT INTO assistant.schema_version VALUES (1);
-- Constancia de cada uso del asistente: quién, qué pidió y cómo terminó. Nunca el texto de los mensajes.
CREATE TABLE assistant.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id text NOT NULL,
  role text NOT NULL,
  action text NOT NULL CHECK (action IN ('list','create','read','message')),
  conversation_id uuid,
  page_id integer,
  -- Estado con el que respondió la API; vacío mientras la petición sigue en curso.
  status integer,
  duration_ms integer,
  saved boolean
);
CREATE INDEX audit_at ON assistant.audit(at);
CREATE INDEX audit_user ON assistant.audit(user_id, at);
