-- El asistente también propone textos para un campo: la constancia admite esa acción.
ALTER TABLE assistant.audit DROP CONSTRAINT audit_action_check;
ALTER TABLE assistant.audit ADD CONSTRAINT audit_action_check
  CHECK (action IN ('list','create','read','message','suggest'));
UPDATE assistant.schema_version SET version = 2;
