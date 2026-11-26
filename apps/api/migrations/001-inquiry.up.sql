CREATE SCHEMA inquiry;
CREATE TABLE inquiry.schema_version (version integer PRIMARY KEY);
INSERT INTO inquiry.schema_version VALUES (1);
CREATE TABLE inquiry.requests (
  id uuid PRIMARY KEY,
  site_id text NOT NULL,
  key_hash text NOT NULL,
  body_hash text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(site_id, key_hash)
);
CREATE TABLE inquiry.outbox (
  id uuid PRIMARY KEY REFERENCES inquiry.requests(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','retry','delivered','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_due ON inquiry.outbox(next_attempt_at) WHERE state IN ('pending','retry');
CREATE TABLE inquiry.events (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inquiry_id uuid NOT NULL REFERENCES inquiry.requests(id) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('pending','retry','delivered','failed')),
  attempt integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
