import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE INDEX illapa_account_authority_history_idx
      ON authorization_events ((COALESCE(after_data->>'id', before_data->>'id')), id)
      WHERE entity = 'users';

    -- Infer the operator's system role at the time of an audited change.
    -- The first subsequent event supplies the prior role for accounts that
    -- predate auditing. A missing operator is not treated as a trusted one.
    CREATE FUNCTION illapa_account_eligible_for_authority(target integer) RETURNS boolean
    LANGUAGE sql STABLE AS $fn$
      SELECT EXISTS (
        SELECT 1 FROM users u WHERE u.id = target AND (
          u.role = 'administrator' OR NOT EXISTS (
            SELECT 1 FROM authorization_events e
            WHERE e.entity = 'users' AND COALESCE(e.after_data->>'id', e.before_data->>'id') = target::text
              AND e.actor_id IS NOT NULL AND e.actor_id <> target
              AND (e.operation = 'INSERT' OR e.before_data->>'email' IS DISTINCT FROM e.after_data->>'email'
                AND e.operation = 'UPDATE' OR e.after_data->>'credentials_changed' = 'true')
              AND COALESCE(
                (SELECT a.after_data->>'role' FROM authorization_events a
                  WHERE a.entity = 'users' AND COALESCE(a.after_data->>'id', a.before_data->>'id') = e.actor_id::text
                    AND a.id < e.id ORDER BY a.id DESC LIMIT 1),
                (SELECT a.before_data->>'role' FROM authorization_events a
                  WHERE a.entity = 'users' AND COALESCE(a.after_data->>'id', a.before_data->>'id') = e.actor_id::text
                    AND a.id > e.id ORDER BY a.id LIMIT 1),
                (SELECT operator.role::text FROM users operator WHERE operator.id = e.actor_id)
              ) IS DISTINCT FROM 'administrator'
          )
        )
      )
    $fn$;

    CREATE FUNCTION illapa_account_management_compatible(capability text) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $fn$
      SELECT capability IN ('users.manage', 'audit.read', 'pages.read', 'media.read')
    $fn$;

    -- Use assigned capabilities, so a locked account or archived site cannot
    -- make an incompatible combination temporarily eligible.
    CREATE FUNCTION illapa_account_management_separated(target integer) RETURNS boolean
    LANGUAGE sql STABLE AS $fn$
      SELECT NOT EXISTS (
        SELECT rc.capability FROM global_grants g
          JOIN authorization_role_capabilities rc ON rc.role_id = g.role_id WHERE g.user_id = target
        UNION ALL
        SELECT rc.capability FROM site_memberships m
          JOIN authorization_role_capabilities rc ON rc.role_id = m.authorization_role_id WHERE m.user_id = target
      EXCEPT
        SELECT capability FROM authorization_capability_catalog WHERE illapa_account_management_compatible(capability)
      ) AND NOT EXISTS (SELECT 1 FROM editorial_policy_managers WHERE user_id = target)
    $fn$;

    ALTER FUNCTION illapa_global_capabilities(integer) RENAME TO illapa_global_capabilities_before_separation;
    ALTER FUNCTION illapa_site_capabilities(integer, integer) RENAME TO illapa_site_capabilities_before_separation;

    CREATE FUNCTION illapa_global_capabilities(p_user integer) RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
      SELECT c FROM illapa_global_capabilities_before_separation(p_user) c
      WHERE illapa_account_eligible_for_authority(p_user)
        AND (c <> 'users.manage' OR illapa_is_administrator(p_user) OR illapa_account_management_separated(p_user))
    $fn$;

    CREATE FUNCTION illapa_site_capabilities(p_user integer, p_site integer) RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
      SELECT c FROM illapa_site_capabilities_before_separation(p_user, p_site) c
      WHERE illapa_account_eligible_for_authority(p_user)
    $fn$;

    CREATE FUNCTION illapa_guard_authority_recipient() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      BEGIN
        IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
        IF TG_TABLE_NAME = 'policy_delegations' THEN
          IF NEW.decision = 'revoke' THEN RETURN NEW; END IF;
        END IF;
        IF NOT illapa_account_eligible_for_authority(NEW.user_id) THEN
          RAISE EXCEPTION 'No se puede asignar autoridad a la cuenta indicada.' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END
    $fn$;

    -- All three tables already take the authority lock and check the actor.
    CREATE TRIGGER illapa_authority_recipient BEFORE INSERT OR UPDATE ON site_memberships
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_authority_recipient();
    CREATE TRIGGER illapa_authority_recipient BEFORE INSERT ON global_grants
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_authority_recipient();
    CREATE TRIGGER illapa_authority_recipient BEFORE INSERT ON policy_delegations
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_authority_recipient();

    DROP TRIGGER illapa_user_authority_write ON users;
    DROP TRIGGER zzz_illapa_user_authority_delete ON users;
    ALTER FUNCTION illapa_guard_user_authority() RENAME TO illapa_guard_user_authority_before_separation;

    CREATE FUNCTION illapa_guard_user_authority() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer; administrator boolean; credentials_changed boolean;
      BEGIN
        IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
        END IF;

        IF TG_OP = 'UPDATE' THEN
          IF NEW.id <> OLD.id THEN
            RAISE EXCEPTION 'El identificador de la cuenta es inmutable.' USING ERRCODE = '42501';
          END IF;
          -- Payload synchronizes sessions and timestamps outside account
          -- management. The identity attestation still protects those writes.
          IF (NEW.role, NEW.email, NEW.hash, NEW.salt, NEW.reset_password_token, NEW.reset_password_expiration, NEW.lock_until, NEW.login_attempts)
            IS NOT DISTINCT FROM
            (OLD.role, OLD.email, OLD.hash, OLD.salt, OLD.reset_password_token, OLD.reset_password_expiration, OLD.lock_until, OLD.login_attempts) THEN
            RETURN NEW;
          END IF;
        END IF;

        actor := illapa_authorization_actor();
        administrator := illapa_is_administrator(actor);
        IF actor IS NULL THEN
          RAISE EXCEPTION 'Se requiere la atestación de la operación de cuenta.' USING ERRCODE = '42501';
        END IF;

        IF TG_OP = 'INSERT' THEN
          IF administrator OR (actor = 0 AND NEW.role = 'administrator' AND NOT EXISTS (SELECT 1 FROM users WHERE id <> NEW.id)) THEN
            RETURN NEW;
          END IF;
          RAISE EXCEPTION 'El alta de cuentas requiere un administrador global.' USING ERRCODE = '42501';
        ELSIF TG_OP = 'DELETE' THEN
          IF actor <> OLD.id AND (administrator
            OR (illapa_has_global_capability(actor, 'users.manage') AND illapa_is_unprivileged_account(OLD.id))) THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'No se puede eliminar la cuenta indicada.' USING ERRCODE = '42501';
        END IF;

        IF NEW.role IS DISTINCT FROM OLD.role THEN
          IF NOT administrator OR actor = OLD.id THEN
            RAISE EXCEPTION 'Solo otro administrador global puede cambiar el rol de sistema.' USING ERRCODE = '42501';
          END IF;
          -- The AFTER trigger sees NEW.role, so eligibility for elevation
          -- must be checked separately before the row update (see below).
          RETURN NEW;
        END IF;

        credentials_changed := (NEW.email, NEW.hash, NEW.salt, NEW.reset_password_token, NEW.reset_password_expiration)
          IS DISTINCT FROM (OLD.email, OLD.hash, OLD.salt, OLD.reset_password_token, OLD.reset_password_expiration);
        IF actor = 0 AND NEW.email IS NOT DISTINCT FROM OLD.email OR actor = OLD.id OR administrator THEN
          RETURN NEW;
        END IF;
        IF credentials_changed THEN
          RAISE EXCEPTION 'La gestión delegada de cuentas no permite cambiar correo ni credenciales.' USING ERRCODE = '42501';
        END IF;
        IF NEW.lock_until IS NULL AND COALESCE(NEW.login_attempts, 0) = 0
          AND illapa_has_global_capability(actor, 'users.manage') AND illapa_is_unprivileged_account(OLD.id) THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'No se puede desbloquear la cuenta indicada.' USING ERRCODE = '42501';
      END
    $fn$;

    -- Payload upserts users. Insert authorization must inspect the actual
    -- result; the BEFORE UPDATE guard sees the old role for an elevation.
    CREATE FUNCTION illapa_revoke_changed_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer;
      BEGIN
        IF (NEW.role, NEW.email, NEW.hash, NEW.salt) IS NOT DISTINCT FROM (OLD.role, OLD.email, OLD.hash, OLD.salt) THEN
          RETURN NEW;
        END IF;
        IF NEW.role = 'administrator' AND OLD.role <> 'administrator'
          AND NOT illapa_account_eligible_for_authority(OLD.id) THEN
          RAISE EXCEPTION 'No se puede asignar autoridad a la cuenta indicada.' USING ERRCODE = '42501';
        END IF;
        actor := illapa_authorization_actor();
        -- The authentication service may rehash after a successful login.
        IF actor IS DISTINCT FROM 0 OR NEW.email IS DISTINCT FROM OLD.email OR NEW.role IS DISTINCT FROM OLD.role THEN
          NEW.reset_password_token := NULL;
          NEW.reset_password_expiration := NULL;
          DELETE FROM users_sessions WHERE _parent_id = OLD.id;
        END IF;
        RETURN NEW;
      END
    $fn$;
    CREATE TRIGGER zzz_illapa_revoke_changed_identity BEFORE UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_revoke_changed_identity();
    CREATE TRIGGER illapa_user_authority_write AFTER INSERT OR UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();
    CREATE TRIGGER zzz_illapa_user_authority_delete BEFORE DELETE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();

    ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_separation;
    CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
      BEGIN
        PERFORM illapa_apply_base_privileges_separation();
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
          -- Renaming preserved the former live functions' grants.
          REVOKE EXECUTE ON FUNCTION illapa_global_capabilities_before_separation(integer),
            illapa_site_capabilities_before_separation(integer, integer) FROM illapa_app;
          GRANT EXECUTE ON FUNCTION illapa_account_eligible_for_authority(integer),
            illapa_account_management_compatible(text) TO illapa_app;
        END IF;
      END
    $fn$;
    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP TRIGGER illapa_authority_recipient ON site_memberships;
    DROP TRIGGER illapa_authority_recipient ON global_grants;
    DROP TRIGGER illapa_authority_recipient ON policy_delegations;
    DROP TRIGGER zzz_illapa_revoke_changed_identity ON users;
    DROP TRIGGER illapa_user_authority_write ON users;
    DROP TRIGGER zzz_illapa_user_authority_delete ON users;
    DROP FUNCTION illapa_revoke_changed_identity(), illapa_guard_user_authority(), illapa_guard_authority_recipient();
    ALTER FUNCTION illapa_guard_user_authority_before_separation() RENAME TO illapa_guard_user_authority;
    CREATE TRIGGER illapa_user_authority_write AFTER INSERT OR UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();
    CREATE TRIGGER zzz_illapa_user_authority_delete BEFORE DELETE ON users
      FOR EACH ROW EXECUTE FUNCTION illapa_guard_user_authority();

    DROP FUNCTION illapa_site_capabilities(integer, integer), illapa_global_capabilities(integer);
    ALTER FUNCTION illapa_site_capabilities_before_separation(integer, integer) RENAME TO illapa_site_capabilities;
    ALTER FUNCTION illapa_global_capabilities_before_separation(integer) RENAME TO illapa_global_capabilities;
    DROP FUNCTION illapa_account_management_separated(integer), illapa_account_management_compatible(text),
      illapa_account_eligible_for_authority(integer);
    DROP INDEX illapa_account_authority_history_idx;
    DROP FUNCTION illapa_apply_privileges();
    ALTER FUNCTION illapa_apply_base_privileges_separation() RENAME TO illapa_apply_privileges;
    SELECT illapa_apply_privileges();
  `)
}
