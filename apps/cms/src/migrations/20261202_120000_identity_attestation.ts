/** TER-34 · Identity and authority writes need the application attestation.
 *
 * Closes the open P1 identity chain of 20261127_100001_db_authority: with the
 * runtime credential alone one could write `users` (accounts, password hash and
 * salt, reset tokens, role, email, lockout), `users_sessions`,
 * `site_memberships` (naming a real administrator in `illapa.actor`),
 * `policy_delegations` and `editorial_policies`, then sign in through the CMS
 * and publish with those accounts. From now on a runtime session may write a
 * row of those tables only inside a transaction that carries the identity
 * attestation of the CMS process (`illapa.identity_attestation`): HMAC-SHA256
 * with the key in `illapa_vault` over `identity`, the instance nonce and the
 * current transaction, the encoding of `illapa_attestation_message`. The key,
 * vault, rotation and restore procedure are the ones of the decision
 * attestation; see src/operations/identityAttestation.ts and
 * docs/security/DATABASE_ROLES.md.
 *
 * The guard runs last among the BEFORE ROW triggers (`zz_` prefix), after the
 * authority triggers (last administrator, membership audit, governance), so a
 * row incoherent with them still reports their precise rule. Sessions of the
 * schema owner (migrations, restores, fixtures) are exempt, as for decisions.
 *
 * Additive: no existing row is re-validated and no privilege changes. down only
 * on an attested disposable database.
 */
import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE FUNCTION illapa_identity_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE presented text := current_setting('illapa.identity_attestation', true); v_secret bytea; v_instance text;
    BEGIN
      IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
        IF presented IS NULL OR presented !~ '^[A-Za-z0-9_-]{1,32}:[0-9a-f]{64}$' THEN
          RAISE EXCEPTION 'Application identity attestation required' USING ERRCODE = '42501';
        END IF;
        SELECT k.secret, i.nonce INTO v_secret, v_instance FROM illapa_vault.attestation_keys k CROSS JOIN illapa_vault.instance i
          WHERE k.key_id = split_part(presented, ':', 1) AND k.retired_at IS NULL;
        IF v_secret IS NULL OR NOT illapa_digest_equal(
            illapa_hmac_sha256(v_secret, illapa_attestation_message('identity', v_instance, pg_current_xact_id(), ARRAY[]::text[])),
            decode(split_part(presented, ':', 2), 'hex')) THEN
          RAISE EXCEPTION 'Application identity attestation required' USING ERRCODE = '42501';
        END IF;
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER zz_illapa_identity_attestation BEFORE INSERT OR UPDATE OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION illapa_identity_guard();
  CREATE TRIGGER zz_illapa_identity_attestation BEFORE INSERT OR UPDATE OR DELETE ON users_sessions
    FOR EACH ROW EXECUTE FUNCTION illapa_identity_guard();
  CREATE TRIGGER zz_illapa_identity_attestation BEFORE INSERT OR UPDATE OR DELETE ON site_memberships
    FOR EACH ROW EXECUTE FUNCTION illapa_identity_guard();
  CREATE TRIGGER zz_illapa_identity_attestation BEFORE INSERT ON policy_delegations
    FOR EACH ROW EXECUTE FUNCTION illapa_identity_guard();
  CREATE TRIGGER zz_illapa_identity_attestation BEFORE INSERT ON editorial_policies
    FOR EACH ROW EXECUTE FUNCTION illapa_identity_guard();
  -- Pins search_path and revokes EXECUTE from PUBLIC on the new function.
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TRIGGER zz_illapa_identity_attestation ON users;
  DROP TRIGGER zz_illapa_identity_attestation ON users_sessions;
  DROP TRIGGER zz_illapa_identity_attestation ON site_memberships;
  DROP TRIGGER zz_illapa_identity_attestation ON policy_delegations;
  DROP TRIGGER zz_illapa_identity_attestation ON editorial_policies;
  DROP FUNCTION illapa_identity_guard();
  `)
}
