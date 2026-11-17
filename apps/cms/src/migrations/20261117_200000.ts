import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE illapa_authority_guard (id integer PRIMARY KEY CHECK (id = 1), revision bigint NOT NULL);
    INSERT INTO illapa_authority_guard VALUES (1, 0);
    CREATE FUNCTION illapa_serialize_authority() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id = 1;
      RETURN NULL;
    END $$;
    CREATE TRIGGER illapa_authority_lock BEFORE INSERT OR UPDATE OR DELETE ON users
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE FUNCTION illapa_protect_authority() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.role = 'administrator' AND (TG_OP = 'DELETE' OR NEW.role <> 'administrator') THEN
        IF NOT EXISTS (SELECT 1 FROM users WHERE role = 'administrator' AND id <> OLD.id
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
          RAISE EXCEPTION 'The last administrator cannot be revoked' USING ERRCODE = '23514';
        END IF;
        DELETE FROM users_sessions WHERE _parent_id = OLD.id;
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER illapa_authority_protection BEFORE UPDATE OR DELETE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_protect_authority();
    ALTER TABLE sites ALTER COLUMN market SET DEFAULT 'global';
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  if (process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN !== 'disposable-only') {
    throw new Error('migrate:down is restricted to disposable databases; use the recovery runbook')
  }
  await db.execute(sql`
    DROP TRIGGER illapa_authority_protection ON users;
    DROP TRIGGER illapa_authority_lock ON users;
    DROP FUNCTION illapa_protect_authority();
    DROP FUNCTION illapa_serialize_authority();
    DROP TABLE illapa_authority_guard;
    ALTER TABLE sites ALTER COLUMN market DROP DEFAULT;
  `)
}
