import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import type { Capability } from '../../access/capabilities'
import { readAuthority } from '../../access/permissions'

type PermissionSource = {
  kind: 'administrator' | 'membership' | 'grant' | 'delegation'
  id: number | null
  name: string
}
type Permission = { capability: Capability; sources: PermissionSource[] }

export function readEffectivePermissions(req: PayloadRequest, email: string, site: string) {
  return readAuthority(req, async (db, actor) => {
    const { rows } = await db.execute<{
      email: string; site_name: string | null; site_status: string | null; locked: boolean
      global_permissions: Permission[]; site_permissions: Permission[]
    }>(sql`
      WITH target AS (
        SELECT u.id, u.email, u.lock_until > CURRENT_TIMESTAMP AS locked,
          s.id AS site, s.site_id, s.name AS site_name, s.status::text AS site_status,
          illapa_is_administrator(u.id) AS administrator
        FROM users u LEFT JOIN sites s ON s.site_id = ${site}
        WHERE lower(u.email) = lower(${email}) AND illapa_has_global_capability(${actor}, 'audit.read')
      ), effective AS (
        SELECT 'global' AS scope, c AS capability FROM target t CROSS JOIN LATERAL illapa_global_capabilities(t.id) c
        UNION ALL
        SELECT 'site', c FROM target t CROSS JOIN LATERAL illapa_site_capabilities(t.id, t.site) c
      ), sources AS (
        SELECT e.scope, e.capability, 'administrator' AS kind, NULL::integer AS id, 'Administrador global' AS name
        FROM target t CROSS JOIN effective e
        WHERE t.administrator AND (e.scope = 'global' OR t.site_status <> 'archived')
        UNION ALL
        SELECT 'global', rc.capability, 'grant', g.id, r.name
        FROM target t JOIN global_grants g ON g.user_id = t.id
        JOIN authorization_roles r ON r.id = g.role_id JOIN authorization_role_capabilities rc ON rc.role_id = r.id
        UNION ALL
        SELECT 'site', rc.capability, 'membership', m.id, r.name
        FROM target t JOIN site_memberships m ON m.user_id = t.id AND m.site_id = t.site
        JOIN authorization_roles r ON r.id = m.authorization_role_id JOIN authorization_role_capabilities rc ON rc.role_id = r.id
        UNION ALL
        SELECT 'site', capability, 'delegation', NULL, 'Delegación de políticas del sitio'
        FROM target t JOIN editorial_policy_managers d ON d.user_id = t.id AND d.site_key = t.site_id
        CROSS JOIN (VALUES ('policies.manage'), ('declarative.exposure')) AS capabilities(capability)
      ), explained AS (
        SELECT e.scope, e.capability, COALESCE((SELECT jsonb_agg(
          jsonb_build_object('kind', s.kind, 'id', s.id, 'name', s.name) ORDER BY s.kind, s.name, s.id)
          FROM sources s WHERE s.scope = e.scope AND s.capability = e.capability), '[]'::jsonb) AS sources
        FROM effective e
      )
      SELECT t.email, t.site_name, t.site_status, COALESCE(t.locked, false) AS locked,
        COALESCE((SELECT jsonb_agg(to_jsonb(e) - 'scope' ORDER BY e.capability) FROM explained e WHERE scope = 'global'), '[]'::jsonb) AS global_permissions,
        COALESCE((SELECT jsonb_agg(to_jsonb(e) - 'scope' ORDER BY e.capability) FROM explained e WHERE scope = 'site'), '[]'::jsonb) AS site_permissions
      FROM target t`)
    return rows[0]
  })
}

export const auditPageSize = 30

type AuditEvent = {
  id: string; actor_id: number | null; actor_email: string | null; entity: string; operation: string; occurred_at: Date
  record_id: string; target_id: number | null; target_email: string | null; site_name: string | null; site_id: number | null
  role_name: string | null; previous_role_name: string | null; account_changes: string[]
  // HU-00: solo en los eventos de `sites` (cambio de la URL del frontend).
  site_key: string | null; previous_frontend_url: string | null; frontend_url: string | null
  // HU-01: ruta base del sitio en esa web, antes y después del mismo cambio.
  previous_frontend_base_path: string | null; frontend_base_path: string | null
}

export function readAccessAudit(req: PayloadRequest, account: number | null, cursor: string | null, newer: boolean) {
  return readAuthority(req, async (db, actor) => {
    const { rows } = await db.execute<AuditEvent>(sql`
      WITH recent AS (
        SELECT id, actor_id, entity, operation, occurred_at, before_data, after_data,
          COALESCE(after_data, before_data) AS snapshot
        FROM authorization_events
        WHERE illapa_has_global_capability(${actor}, 'audit.read')
          AND (${account}::integer IS NULL OR CASE entity
            WHEN 'users' THEN COALESCE(after_data->>'id', before_data->>'id')
            ELSE COALESCE(after_data->>'user_id', before_data->>'user_id') END = ${account}::text)
          AND ${cursor === null ? sql`true` : newer ? sql`id > ${cursor}::bigint` : sql`id < ${cursor}::bigint`}
        ORDER BY id ${newer ? sql`ASC` : sql`DESC`} LIMIT ${auditPageSize + 1}
      ), subjects AS (
        SELECT *, CASE WHEN entity = 'users' THEN snapshot->>'id' ELSE snapshot->>'user_id' END::integer AS target_id,
          (snapshot->>'site_id')::integer AS site_id
        FROM recent
      )
      SELECT e.id::text, e.actor_id, COALESCE(operator.email, previous_operator.email) AS actor_email,
        e.entity, e.operation, e.occurred_at, e.snapshot->>'id' AS record_id, e.target_id, e.site_id,
        COALESCE(CASE WHEN e.entity = 'users' THEN e.snapshot->>'email' END, person.email, previous_person.email) AS target_email,
        s.name AS site_name, COALESCE(CASE WHEN e.entity = 'authorization_roles' THEN e.snapshot->>'name' END, r.name) AS role_name,
        old_role.name AS previous_role_name,
        CASE WHEN e.entity = 'users' AND e.operation = 'UPDATE' THEN array_remove(ARRAY[
          CASE WHEN e.before_data->>'role' IS DISTINCT FROM e.after_data->>'role' THEN 'rol de sistema' END,
          CASE WHEN e.before_data->>'email' IS DISTINCT FROM e.after_data->>'email' THEN 'correo' END,
          CASE WHEN e.after_data->>'credentials_changed' = 'true' THEN 'credenciales' END,
          CASE WHEN e.before_data->>'lock_until' IS DISTINCT FROM e.after_data->>'lock_until' THEN 'bloqueo' END
        ], NULL) ELSE ARRAY[]::text[] END AS account_changes,
        CASE WHEN e.entity = 'sites' THEN e.snapshot->>'site_key' END AS site_key,
        CASE WHEN e.entity = 'sites' THEN e.before_data->>'frontend_url' END AS previous_frontend_url,
        CASE WHEN e.entity = 'sites' THEN e.after_data->>'frontend_url' END AS frontend_url,
        CASE WHEN e.entity = 'sites' THEN e.before_data->>'frontend_base_path' END AS previous_frontend_base_path,
        CASE WHEN e.entity = 'sites' THEN e.after_data->>'frontend_base_path' END AS frontend_base_path
      FROM subjects e
      LEFT JOIN users operator ON operator.id = e.actor_id
      LEFT JOIN users person ON person.id = e.target_id
      LEFT JOIN sites s ON s.id = e.site_id
      LEFT JOIN authorization_roles r ON r.id = COALESCE(e.snapshot->>'authorization_role_id', e.snapshot->>'role_id')::integer
      LEFT JOIN authorization_roles old_role ON e.operation = 'UPDATE'
        AND old_role.id = (e.before_data->>'authorization_role_id')::integer AND old_role.id <> r.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(h.after_data->>'email', h.before_data->>'email') AS email FROM authorization_events h
        WHERE e.actor_id IS NOT NULL AND operator.id IS NULL AND h.entity = 'users'
          AND COALESCE(h.after_data->>'id', h.before_data->>'id') = e.actor_id::text ORDER BY h.id DESC LIMIT 1
      ) previous_operator ON true
      LEFT JOIN LATERAL (
        SELECT COALESCE(h.after_data->>'email', h.before_data->>'email') AS email FROM authorization_events h
        WHERE e.target_id IS NOT NULL AND person.id IS NULL AND e.entity <> 'users' AND h.entity = 'users'
          AND COALESCE(h.after_data->>'id', h.before_data->>'id') = e.target_id::text ORDER BY h.id DESC LIMIT 1
      ) previous_person ON true
      ORDER BY e.id ${newer ? sql`ASC` : sql`DESC`}`)
    const page = rows.slice(0, auditPageSize)
    if (newer) page.reverse()
    return { events: page, older: newer ? page.length > 0 : rows.length > auditPageSize,
      newer: newer ? rows.length > auditPageSize : cursor !== null && page.length > 0 }
  })
}
