import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** Only the derived composition index changes. Native versions, approvals,
 * publication hashes and template structures keep their exact historical data.
 * CREATE OR REPLACE retains the existing function owner and execution ACL. */
function projection(versioned: boolean) {
  return sql.raw(`
    CREATE OR REPLACE FUNCTION public.illapa_page_version_usage(p_version text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $fn$
    DECLARE t record; q text := ''; result jsonb;
    BEGIN
      IF p_version IS NULL OR p_version !~ '^[1-9][0-9]{0,9}$' THEN RETURN NULL; END IF;
      FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE '\\_pages\\_v\\_blocks\\_%'
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'instance_id' AND NOT a.attisdropped)
        ORDER BY c.relname LOOP
        q := q || CASE WHEN q = '' THEN '' ELSE ' UNION ALL ' END || format(
          'SELECT _order, %L::text AS block_type, instance_id, slot, placement, anchor, hidden${versioned ? ', coalesce(schema_version, 1) AS schema_version' : ''} FROM public.%I WHERE _parent_id = $1 AND _path = %L',
          replace(substr(t.relname, 17), '_', '-'), t.relname, 'version.sections');
      END LOOP;
      IF q = '' THEN RETURN jsonb_build_object('instances', '[]'::jsonb); END IF;
      EXECUTE 'SELECT coalesce(jsonb_agg(jsonb_build_object(''instanceId'', NULLIF(instance_id, ''''), ''blockType'', block_type,
        ${versioned ? "''schemaVersion'', schema_version," : ''}
        ''slot'', NULLIF(slot, ''''), ''placement'', NULLIF(placement, ''''), ''anchor'', NULLIF(anchor, ''''),
        ''hidden'', coalesce(hidden, false)) ORDER BY _order), ''[]''::jsonb) FROM (' || q || ') b'
        INTO result USING p_version::integer;
      RETURN jsonb_build_object('instances', result);
    END $fn$;
  `)
}

async function verifyIndex(db: MigrateUpArgs['db']) {
  await db.execute(sql`
    LOCK TABLE public.template_page_links IN ACCESS EXCLUSIVE MODE;
    DO $verify$ BEGIN
      IF EXISTS (SELECT 1 FROM public.template_page_links l
        WHERE l.usage IS DISTINCT FROM public.illapa_page_version_usage(l.version_id)) THEN
        RAISE EXCEPTION 'Composition usage must match its native version before changing its representation';
      END IF;
    END $verify$;
  `)
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await verifyIndex(db)
  await db.execute(projection(true))
  // The existing owner-only path of illapa_template_link_guard permits this
  // maintenance operation. No trigger is disabled and runtime rights stay put.
  await db.execute(sql`UPDATE public.template_page_links SET usage = public.illapa_page_version_usage(version_id)`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await verifyIndex(db)
  await db.execute(sql`DO $protect$ BEGIN
    IF EXISTS (SELECT 1 FROM public.template_page_links l CROSS JOIN LATERAL jsonb_array_elements(l.usage->'instances') i(item)
      WHERE i.item->>'schemaVersion' IS DISTINCT FROM '1') THEN
      RAISE EXCEPTION 'Composition usage rollback cannot discard a non-v1 schema version';
    END IF;
  END $protect$`)
  await db.execute(projection(false))
  await db.execute(sql`UPDATE public.template_page_links SET usage = public.illapa_page_version_usage(version_id)`)
}
