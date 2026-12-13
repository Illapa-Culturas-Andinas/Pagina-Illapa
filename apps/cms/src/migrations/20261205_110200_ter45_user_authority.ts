import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE FUNCTION illapa_is_unprivileged_account(target integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
      SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = target AND u.role <> 'administrator'
        AND NOT EXISTS (SELECT 1 FROM global_grants g WHERE g.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM site_memberships m WHERE m.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM editorial_policy_managers d WHERE d.user_id = u.id))
    $fn$;

    CREATE FUNCTION illapa_guard_user_authority() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer;
      BEGIN
        IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'UPDATE' THEN
          IF NEW.id <> OLD.id THEN
            RAISE EXCEPTION 'El identificador de la cuenta es inmutable.' USING ERRCODE = '42501';
          END IF;
          IF (NEW.role, NEW.email, NEW.hash, NEW.salt, NEW.lock_until, NEW.login_attempts, NEW.reset_password_token, NEW.reset_password_expiration)
            IS NOT DISTINCT FROM
            (OLD.role, OLD.email, OLD.hash, OLD.salt, OLD.lock_until, OLD.login_attempts, OLD.reset_password_token, OLD.reset_password_expiration) THEN
            RETURN NEW;
          END IF;
        END IF;

        actor := illapa_authorization_actor();
        IF actor IS NULL THEN
          RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
        END IF;

        IF TG_OP = 'INSERT' THEN
          IF actor = 0 AND NEW.role = 'administrator' AND NOT EXISTS (SELECT 1 FROM users WHERE id <> NEW.id) THEN RETURN NEW; END IF;
          IF illapa_has_global_capability(actor, 'users.manage')
            AND (NEW.role = 'member' OR illapa_is_administrator(actor)) THEN RETURN NEW; END IF;
        ELSIF TG_OP = 'UPDATE' THEN
          IF NEW.role IS DISTINCT FROM OLD.role THEN
            IF actor <> OLD.id AND illapa_is_administrator(actor) THEN RETURN NEW; END IF;
          ELSIF actor = 0 THEN
            -- Attested authentication service writes (login or password recovery).
            IF NEW.email IS NOT DISTINCT FROM OLD.email THEN RETURN NEW; END IF;
          ELSIF actor = OLD.id OR illapa_is_administrator(actor)
            OR (illapa_has_global_capability(actor, 'users.manage') AND illapa_is_unprivileged_account(OLD.id)) THEN
            RETURN NEW;
          END IF;
        ELSIF actor <> OLD.id AND (illapa_is_administrator(actor)
          OR (illapa_has_global_capability(actor, 'users.manage') AND illapa_is_unprivileged_account(OLD.id))) THEN
          RETURN OLD;
        END IF;
        RAISE EXCEPTION 'No puede modificar las credenciales de esta cuenta: o tiene autoridad asignada o usted no tiene la gestión de cuentas requerida. Las cuentas con autoridad recuperan el acceso por restablecimiento por correo.' USING ERRCODE = '42501';
      END
    $fn$;

    CREATE FUNCTION illapa_audit_user_authority() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE before_state jsonb; after_state jsonb; credentials_changed boolean := false;
      BEGIN
        IF TG_OP <> 'INSERT' THEN
          before_state := jsonb_build_object('id', OLD.id, 'role', OLD.role, 'email', OLD.email, 'lock_until', OLD.lock_until);
        END IF;
        IF TG_OP <> 'DELETE' THEN
          after_state := jsonb_build_object('id', NEW.id, 'role', NEW.role, 'email', NEW.email, 'lock_until', NEW.lock_until);
        END IF;
        IF TG_OP = 'UPDATE' THEN
          credentials_changed := (OLD.hash, OLD.salt) IS DISTINCT FROM (NEW.hash, NEW.salt);
        END IF;
        IF before_state IS DISTINCT FROM after_state OR credentials_changed THEN
          IF credentials_changed THEN after_state := after_state || '{"credentials_changed":true}'::jsonb; END IF;
          INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
            VALUES (NULLIF(illapa_authorization_actor(), 0), 'users', TG_OP, before_state, after_state);
        END IF;
        RETURN NULL;
      END
    $fn$;

    -- Payload updates users with an upsert. Check the resulting write, since
    -- BEFORE INSERT also runs for a row that becomes an UPDATE on conflict.
    -- For a deletion, check before foreign keys can remove assignments.
    CREATE TRIGGER illapa_user_authority_write AFTER INSERT OR UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();
    CREATE TRIGGER zzz_illapa_user_authority_delete BEFORE DELETE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();
    CREATE TRIGGER zz_illapa_user_authority_audit AFTER INSERT OR UPDATE OR DELETE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_audit_user_authority();

    CREATE TRIGGER immutable_authorization_events BEFORE UPDATE OR DELETE OR TRUNCATE ON authorization_events
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

    ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_ter45_users;
    CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
      BEGIN
        PERFORM illapa_apply_base_privileges_ter45_users();
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
          GRANT EXECUTE ON FUNCTION illapa_is_unprivileged_account(integer) TO illapa_app;
        END IF;
      END
    $fn$;
    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP TRIGGER immutable_authorization_events ON authorization_events;
    DROP TRIGGER zz_illapa_user_authority_audit ON users;
    DROP TRIGGER illapa_user_authority_write ON users;
    DROP TRIGGER zzz_illapa_user_authority_delete ON users;
    DROP FUNCTION illapa_audit_user_authority(), illapa_guard_user_authority(), illapa_is_unprivileged_account(integer);
    DROP FUNCTION illapa_apply_privileges();
    ALTER FUNCTION illapa_apply_base_privileges_ter45_users() RENAME TO illapa_apply_privileges;
    SELECT illapa_apply_privileges();
  `)
}
