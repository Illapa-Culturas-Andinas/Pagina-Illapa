import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

// Migration snapshot of the catalog. New capabilities require a forward migration.
const siteCapabilities = [
  'pages.read', 'pages.create', 'pages.update', 'pages.submit', 'pages.review', 'pages.approve', 'pages.publish', 'pages.publish.direct',
  'categories.manage', 'media.read', 'media.manage', 'media.review', 'media.publish', 'settings.manage', 'policies.manage', 'declarative.exposure',
]
const globalCapabilities = [
  'sites.manage', 'declarative.manage', 'templates.manage', 'templates.publish', 'users.manage', 'roles.manage', 'memberships.manage', 'audit.read',
]
const values = (names: string[], scope: string) => names.map(name => `('${name}', '${scope}')`)

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TYPE enum_authorization_roles_scope AS ENUM ('site', 'global');
    CREATE TABLE authorization_capability_catalog (
      capability text PRIMARY KEY,
      scope text NOT NULL CHECK (scope IN ('site', 'global'))
    );
    INSERT INTO authorization_capability_catalog VALUES
      ${sql.raw([...values(siteCapabilities, 'site'), ...values(globalCapabilities, 'global')].join(', '))};

    CREATE TABLE authorization_roles (
      id serial PRIMARY KEY,
      name varchar NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
      description varchar,
      scope enum_authorization_roles_scope NOT NULL,
      capabilities jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(capabilities) = 'array'),
      preset text UNIQUE CHECK (preset IS NULL OR (scope = 'site' AND preset IN ('editor', 'reviewer', 'publisher'))),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX authorization_role_scope_name_idx ON authorization_roles(scope, name);
    CREATE INDEX authorization_roles_created_at_idx ON authorization_roles(created_at);
    CREATE INDEX authorization_roles_updated_at_idx ON authorization_roles(updated_at);

    CREATE TABLE authorization_role_capabilities (
      role_id integer NOT NULL REFERENCES authorization_roles(id) ON DELETE CASCADE,
      capability text NOT NULL REFERENCES authorization_capability_catalog(capability),
      PRIMARY KEY (role_id, capability)
    );
    INSERT INTO authorization_roles(name, description, scope, preset, capabilities) VALUES
      ('Editor', 'Crea borradores, los edita y los envía a revisión.', 'site', 'editor',
        '["pages.read","pages.create","pages.update","pages.submit","media.read","media.manage"]'),
      ('Revisor', 'Aprueba o devuelve versiones en revisión.', 'site', 'reviewer',
        '["pages.read","pages.review","pages.approve","media.read","media.review"]'),
      ('Publicador', 'Publica versiones aprobadas y puede retirar medios y registros declarativos.', 'site', 'publisher',
        '["pages.read","pages.publish","media.read","media.publish"]');
    INSERT INTO authorization_role_capabilities(role_id, capability)
      SELECT r.id, c.capability FROM authorization_roles r CROSS JOIN LATERAL jsonb_array_elements_text(r.capabilities) c(capability);

    CREATE TABLE global_grants (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      role_id integer NOT NULL REFERENCES authorization_roles(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX global_grant_user_role_idx ON global_grants(user_id, role_id);
    CREATE INDEX global_grants_user_idx ON global_grants(user_id);
    CREATE INDEX global_grants_role_idx ON global_grants(role_id);
    CREATE INDEX global_grants_created_at_idx ON global_grants(created_at);
    CREATE INDEX global_grants_updated_at_idx ON global_grants(updated_at);

    CREATE TABLE authorization_events (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_id integer,
      entity text NOT NULL,
      operation text NOT NULL,
      before_data jsonb,
      after_data jsonb,
      occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );

    ALTER TABLE site_memberships ADD COLUMN authorization_role_id integer REFERENCES authorization_roles(id) ON DELETE RESTRICT;
    ALTER TABLE site_memberships DISABLE TRIGGER illapa_membership_audit;
    UPDATE site_memberships m SET authorization_role_id = r.id FROM authorization_roles r WHERE m.role::text = r.preset;
    ALTER TABLE site_memberships ENABLE TRIGGER illapa_membership_audit;
    ALTER TABLE site_memberships ALTER COLUMN authorization_role_id SET NOT NULL, ALTER COLUMN role DROP NOT NULL;
    CREATE UNIQUE INDEX site_membership_user_site_role_idx ON site_memberships(user_id, site_id, authorization_role_id);
    CREATE INDEX site_memberships_authorization_role_idx ON site_memberships(authorization_role_id);

    CREATE FUNCTION illapa_is_administrator(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
      SELECT EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = 'administrator'
        AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP))
    $fn$;

    CREATE FUNCTION illapa_global_capabilities(p_user integer) RETURNS SETOF text LANGUAGE sql STABLE AS $fn$
      SELECT c.capability FROM authorization_capability_catalog c JOIN users u ON u.id = p_user
      WHERE c.scope = 'global' AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
        AND (u.role = 'administrator' OR EXISTS (
          SELECT 1 FROM global_grants g JOIN authorization_role_capabilities rc ON rc.role_id = g.role_id
          WHERE g.user_id = p_user AND rc.capability = c.capability))
    $fn$;

    CREATE FUNCTION illapa_site_capabilities(p_user integer, p_site integer) RETURNS SETOF text LANGUAGE sql STABLE AS $fn$
      SELECT c.capability FROM authorization_capability_catalog c
      JOIN users u ON u.id = p_user JOIN sites s ON s.id = p_site
      WHERE c.scope = 'site' AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
        AND (u.role = 'administrator' AND s.status <> 'archived' OR EXISTS (
          SELECT 1 FROM site_memberships m JOIN authorization_role_capabilities rc ON rc.role_id = m.authorization_role_id
          WHERE m.user_id = p_user AND m.site_id = p_site AND rc.capability = c.capability)
          OR c.capability IN ('policies.manage', 'declarative.exposure') AND EXISTS (
            SELECT 1 FROM editorial_policy_managers d WHERE d.user_id = p_user AND d.site_key = s.site_id))
    $fn$;

    CREATE FUNCTION illapa_has_global_capability(p_user integer, p_capability text) RETURNS boolean LANGUAGE sql STABLE AS $fn$
      SELECT EXISTS (SELECT 1 FROM illapa_global_capabilities(p_user) c WHERE c = p_capability)
    $fn$;

    CREATE FUNCTION illapa_has_site_capability(p_user integer, p_site integer, p_capability text) RETURNS boolean LANGUAGE sql STABLE AS $fn$
      SELECT EXISTS (SELECT 1 FROM illapa_site_capabilities(p_user, p_site) c WHERE c = p_capability)
    $fn$;

    CREATE FUNCTION illapa_authorization_actor() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer := NULLIF(current_setting('illapa.actor', true), '')::integer;
        presented text := current_setting('illapa.authority_actor_attestation', true);
        v_secret bytea; v_instance text;
      BEGIN
        IF actor IS NULL THEN RETURN NULL; END IF;
        IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = 'authorization_roles'::regclass), 'MEMBER') THEN
          IF presented IS NULL OR presented !~ '^[A-Za-z0-9_-]{1,32}:[0-9a-f]{64}$' THEN
            RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
          END IF;
          SELECT k.secret, i.nonce INTO v_secret, v_instance FROM illapa_vault.attestation_keys k CROSS JOIN illapa_vault.instance i
            WHERE k.key_id = split_part(presented, ':', 1) AND k.retired_at IS NULL;
          IF v_secret IS NULL OR NOT illapa_digest_equal(illapa_hmac_sha256(v_secret,
              illapa_attestation_message('authority-actor', v_instance, pg_current_xact_id(), ARRAY[actor::text])),
              decode(split_part(presented, ':', 2), 'hex')) THEN
            RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
          END IF;
        END IF;
        RETURN actor;
      END
    $fn$;

    CREATE FUNCTION illapa_can_grant_role(actor integer, target integer, site integer, role_id integer) RETURNS boolean
    LANGUAGE sql STABLE AS $fn$
      SELECT actor IS DISTINCT FROM target AND EXISTS (SELECT 1 FROM authorization_roles r
        WHERE r.id = role_id AND r.scope::text = CASE WHEN site IS NULL THEN 'global' ELSE 'site' END
        AND illapa_has_global_capability(actor, 'memberships.manage')
        AND (illapa_is_administrator(actor) OR NOT EXISTS (
          SELECT 1 FROM authorization_role_capabilities rc WHERE rc.role_id = r.id AND NOT CASE WHEN site IS NULL
            THEN illapa_has_global_capability(actor, rc.capability) ELSE illapa_has_site_capability(actor, site, rc.capability) END)))
    $fn$;

    CREATE FUNCTION illapa_can_configure_role(actor integer, target integer, scope text, caps jsonb) RETURNS boolean
    LANGUAGE sql STABLE AS $fn$
      SELECT illapa_has_global_capability(actor, 'roles.manage')
        AND NOT EXISTS (SELECT 1 FROM site_memberships m WHERE m.authorization_role_id = target AND m.user_id = actor)
        AND NOT EXISTS (SELECT 1 FROM global_grants g WHERE g.role_id = target AND g.user_id = actor)
        AND (illapa_is_administrator(actor) OR NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(caps) c WHERE
          scope = 'global' AND NOT illapa_has_global_capability(actor, c)
          OR scope = 'site' AND (
            NOT EXISTS (SELECT 1 FROM sites s WHERE s.status <> 'archived' AND illapa_has_site_capability(actor, s.id, c))
            OR EXISTS (SELECT 1 FROM site_memberships m WHERE m.authorization_role_id = target
              AND NOT illapa_has_site_capability(actor, m.site_id, c)))))
    $fn$;

    CREATE FUNCTION illapa_role_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer; count_allowed integer;
      BEGIN
        actor := illapa_authorization_actor();
        IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.scope <> OLD.scope OR NEW.preset IS DISTINCT FROM OLD.preset)
          OR TG_OP = 'INSERT' AND NEW.preset IS NOT NULL THEN
          RAISE EXCEPTION 'Role scope and preset are immutable' USING ERRCODE = '23514';
        END IF;
        SELECT count(DISTINCT c.capability) INTO count_allowed FROM jsonb_array_elements(NEW.capabilities) v
          JOIN authorization_capability_catalog c ON to_jsonb(c.capability) = v AND c.scope = NEW.scope::text;
        IF count_allowed <> jsonb_array_length(NEW.capabilities) THEN
          RAISE EXCEPTION 'Capabilities must be unique and match the role scope' USING ERRCODE = '23514';
        END IF;
        IF NOT illapa_can_configure_role(actor, NEW.id, NEW.scope::text, NEW.capabilities)
          OR TG_OP = 'UPDATE' AND NOT illapa_can_configure_role(actor, OLD.id, OLD.scope::text, OLD.capabilities) THEN
          RAISE EXCEPTION 'Role change denied' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END
    $fn$;

    CREATE FUNCTION illapa_role_capabilities_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      BEGIN
        DELETE FROM authorization_role_capabilities WHERE role_id = NEW.id;
        INSERT INTO authorization_role_capabilities(role_id, capability)
          SELECT NEW.id, c FROM jsonb_array_elements_text(NEW.capabilities) c;
        INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
          VALUES (illapa_authorization_actor(), TG_TABLE_NAME, TG_OP, CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
        RETURN NULL;
      END
    $fn$;

    CREATE OR REPLACE FUNCTION illapa_membership_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer := illapa_authorization_actor(); next_role authorization_roles;
      BEGIN
        IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.site_id <> OLD.site_id OR NEW.id <> OLD.id) THEN
          RAISE EXCEPTION 'Membership user and site are immutable' USING ERRCODE = '23514';
        END IF;
        IF TG_OP <> 'DELETE' THEN
          IF NEW.authorization_role_id IS NULL THEN
            SELECT id INTO NEW.authorization_role_id FROM authorization_roles WHERE preset = NEW.role::text;
          END IF;
          SELECT * INTO next_role FROM authorization_roles WHERE id = NEW.authorization_role_id;
          IF NOT COALESCE(illapa_can_grant_role(actor, NEW.user_id, NEW.site_id, next_role.id), false)
            OR NOT EXISTS (SELECT 1 FROM sites WHERE id = NEW.site_id AND status <> 'archived') THEN
            RAISE EXCEPTION 'Membership grant denied' USING ERRCODE = '42501';
          END IF;
          NEW.role := next_role.preset::enum_site_memberships_role;
        END IF;
        IF TG_OP <> 'INSERT' AND NOT COALESCE(illapa_can_grant_role(actor, OLD.user_id, OLD.site_id, OLD.authorization_role_id), false) THEN
          RAISE EXCEPTION 'Membership revocation denied' USING ERRCODE = '42501';
        END IF;
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
      END
    $fn$;

    CREATE FUNCTION illapa_membership_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer := illapa_authorization_actor();
      BEGIN
        IF TG_OP = 'UPDATE' AND OLD.authorization_role_id = NEW.authorization_role_id THEN RETURN NULL; END IF;
        IF TG_OP <> 'INSERT' THEN
          INSERT INTO membership_events(actor_id, operation, user_id, site_id, role)
            SELECT actor, 'DELETE', OLD.user_id, OLD.site_id, COALESCE(r.preset, r.name)
            FROM authorization_roles r WHERE r.id = OLD.authorization_role_id;
        END IF;
        IF TG_OP <> 'DELETE' THEN
          INSERT INTO membership_events(actor_id, operation, user_id, site_id, role)
            VALUES (actor, 'INSERT', NEW.user_id, NEW.site_id, COALESCE(NEW.role::text, (SELECT name FROM authorization_roles WHERE id = NEW.authorization_role_id)));
        END IF;
        INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
          VALUES (actor, TG_TABLE_NAME, TG_OP, CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
        RETURN NULL;
      END
    $fn$;

    CREATE FUNCTION illapa_global_grant_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE actor integer := illapa_authorization_actor();
      BEGIN
        IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Global grants are immutable' USING ERRCODE = '23514'; END IF;
        IF (TG_OP = 'INSERT' AND NOT illapa_can_grant_role(actor, NEW.user_id, NULL, NEW.role_id))
            OR (TG_OP = 'DELETE' AND NOT illapa_can_grant_role(actor, OLD.user_id, NULL, OLD.role_id)) THEN
          RAISE EXCEPTION 'Global grant change denied' USING ERRCODE = '42501';
        END IF;
        INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
          VALUES (actor, TG_TABLE_NAME, TG_OP, CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) END, CASE WHEN TG_OP = 'INSERT' THEN to_jsonb(NEW) END);
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
      END
    $fn$;

    CREATE TRIGGER illapa_roles_lock BEFORE INSERT OR UPDATE ON authorization_roles
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER illapa_role_write BEFORE INSERT OR UPDATE ON authorization_roles
      FOR EACH ROW EXECUTE FUNCTION illapa_role_write();
    CREATE TRIGGER illapa_role_capabilities_sync AFTER INSERT OR UPDATE ON authorization_roles
      FOR EACH ROW EXECUTE FUNCTION illapa_role_capabilities_sync();
    CREATE TRIGGER illapa_membership_evidence AFTER INSERT OR UPDATE OR DELETE ON site_memberships
      FOR EACH ROW EXECUTE FUNCTION illapa_membership_evidence();
    CREATE TRIGGER illapa_global_grants_lock BEFORE INSERT OR UPDATE OR DELETE ON global_grants
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER illapa_global_grant_write BEFORE INSERT OR UPDATE OR DELETE ON global_grants
      FOR EACH ROW EXECUTE FUNCTION illapa_global_grant_write();

    ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_ter45;
    CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
      BEGIN
        PERFORM illapa_apply_base_privileges_ter45();
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN RETURN; END IF;
        REVOKE INSERT, UPDATE, DELETE ON authorization_capability_catalog, authorization_role_capabilities,
          authorization_events FROM illapa_app;
        REVOKE DELETE ON authorization_roles FROM illapa_app;
        GRANT EXECUTE ON FUNCTION illapa_is_administrator(integer), illapa_global_capabilities(integer),
          illapa_site_capabilities(integer, integer), illapa_has_global_capability(integer, text),
          illapa_has_site_capability(integer, integer, text), illapa_can_grant_role(integer, integer, integer, integer),
          illapa_can_configure_role(integer, integer, text, jsonb) TO illapa_app;
        IF to_regprocedure('illapa_can_editorial(integer,integer,text,text)') IS NOT NULL THEN
          GRANT EXECUTE ON FUNCTION illapa_can_editorial(integer, integer, text, text),
            illapa_direct_policy(integer, text, text), illapa_extra_review_capability(text) TO illapa_app;
        END IF;
      END
    $fn$;
    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DO $fn$ BEGIN
      IF EXISTS (SELECT 1 FROM site_memberships WHERE role IS NULL) OR EXISTS (SELECT 1 FROM global_grants) THEN
        RAISE EXCEPTION 'Use a pre-migration backup to restore authorization created after TER-45';
      END IF;
    END $fn$;

    DROP TRIGGER illapa_membership_evidence ON site_memberships;
    CREATE OR REPLACE FUNCTION illapa_membership_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
      DECLARE grant_row site_memberships; actor integer;
      BEGIN
        actor := NULLIF(current_setting('illapa.actor', true), '')::integer;
        IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND role = 'administrator'
            AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
          RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Memberships are immutable'; END IF;
        IF TG_OP = 'DELETE' THEN grant_row := OLD; ELSE grant_row := NEW; END IF;
        IF grant_row.user_id = actor THEN RAISE EXCEPTION 'Self membership change denied'; END IF;
        INSERT INTO membership_events(actor_id, operation, user_id, site_id, role)
          VALUES (actor, TG_OP, grant_row.user_id, grant_row.site_id, grant_row.role);
        RETURN grant_row;
      END
    $fn$;
    ALTER TABLE site_memberships ALTER COLUMN role SET NOT NULL, DROP COLUMN authorization_role_id;
    DROP TABLE global_grants, authorization_role_capabilities, authorization_roles, authorization_capability_catalog, authorization_events;
    DROP TYPE enum_authorization_roles_scope;
    DROP FUNCTION illapa_role_write(), illapa_role_capabilities_sync(), illapa_membership_evidence(), illapa_global_grant_write(),
      illapa_can_grant_role(integer, integer, integer, integer), illapa_can_configure_role(integer, integer, text, jsonb),
      illapa_has_global_capability(integer, text), illapa_has_site_capability(integer, integer, text),
      illapa_site_capabilities(integer, integer), illapa_global_capabilities(integer), illapa_authorization_actor(), illapa_is_administrator(integer);
    DROP FUNCTION illapa_apply_privileges();
    ALTER FUNCTION illapa_apply_base_privileges_ter45() RENAME TO illapa_apply_privileges;
    SELECT illapa_apply_privileges();
  `)
}
