import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import type { lockAuthority } from '../editorial/authority.ts'
import { DeclarativeError, parseAttributes } from '../declarative/schema.ts'
import { declarativeProfile } from './declarative.ts'
import { builtinProfiles, isPageKind, type ProfileDefinition } from './model.ts'

type DB = Awaited<ReturnType<typeof lockAuthority>>

const positiveId = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value
    : typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) ? Number(value) : null

type AttributeRow = { key: string; label: string; type: string; required: boolean; maxLength: string | null; min: string | null; max: string | null; options: string | null; isPublic: boolean }
const numeric = (value: string | null) => value === null ? null : Number(value)

/** Loads one immutable declarative definition of `site` as a profile. Returns
 * null when it does not exist on that site. Attributes are re-parsed with the
 * declarative contract, so only its closed field types ever reach a page. */
export async function declarativeDefinitionProfile(db: DB, site: number, id: number): Promise<ProfileDefinition | null> {
  const { rows: [definition] } = await db.execute<{ id: number; key: string; version: number; label: string }>(sql`
    SELECT id, key, version::integer AS version, label FROM declarative_definitions WHERE id = ${id} AND site_id = ${site}`)
  if (!definition) return null
  const { rows } = await db.execute<AttributeRow>(sql`SELECT key, label, type::text AS type, required, max_length::text AS "maxLength",
      min::text AS min, max::text AS max, options, is_public AS "isPublic"
    FROM declarative_definitions_attributes WHERE _parent_id = ${id} ORDER BY _order`)
  try {
    const attributes = parseAttributes(rows.map(row => ({ ...row, maxLength: numeric(row.maxLength), min: numeric(row.min), max: numeric(row.max) })))
    return declarativeProfile(definition, attributes)
  } catch (error) {
    if (error instanceof DeclarativeError) throw new APIError('La definición declarativa del perfil no es válida.', 409)
    throw error
  }
}

/** The profile a page version declares: a built-in profile, or the pinned
 * declarative definition version of the page's own site. */
export async function resolvePageProfile(db: DB, site: number, content: Record<string, unknown>, referenceMode: 'working' | 'public' = 'working'): Promise<ProfileDefinition> {
  const kind = content.pageKind ?? 'generic'
  if (!isPageKind(kind)) throw new APIError('Perfil de contenido no válido.', 400)
  if (kind !== 'declarative') {
    if (content.profileDefinition != null) throw new APIError('Solo un perfil declarativo indica una definición declarativa.', 400)
    if (referenceMode === 'working' && kind === 'destination' && content.profileData && typeof content.profileData === 'object' && 'parent' in content.profileData) {
      const parent = positiveId(content.profileData.parent)
      if (parent !== null) {
        const target = (await db.execute(sql`SELECT 1 FROM editorial_resources r JOIN _pages_v v
          ON v.parent_id::text = r.document_id AND v.id::text = r.version_id
          WHERE r.collection = 'pages' AND r.site_id = ${site} AND r.document_id = ${String(parent)}
            AND v.version_page_kind::text = 'destination'`)).rows[0]
        if (!target) throw new APIError('El destino relacionado debe ser una página Destino del mismo sitio.', 400)
      }
    }
    return builtinProfiles[kind]
  }
  const id = positiveId(content.profileDefinition)
  if (id === null) throw new APIError('Seleccione la definición del perfil declarativo.', 400)
  const profile = await declarativeDefinitionProfile(db, site, id)
  if (!profile) throw new APIError('El perfil declarativo no existe en este sitio.', 400)
  return profile
}

/** Profiles a page of `site` may use: every built-in profile, the latest version
 * of each declarative definition of the site and the pinned versions `pinned`
 * (definitions that existing pages already use). Schema metadata only. */
export async function siteProfiles(db: DB, site: number, pinned: readonly number[] = []): Promise<ProfileDefinition[]> {
  const ids = [...new Set(pinned.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 100)
  const pinnedRows = ids.length ? sql` UNION SELECT id FROM declarative_definitions WHERE site_id = ${site}
    AND id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)})` : sql``
  const { rows } = await db.execute<{ id: number }>(sql`SELECT id FROM (
      SELECT DISTINCT ON (key) id FROM declarative_definitions WHERE site_id = ${site} ORDER BY key, version DESC LIMIT 200) latest${pinnedRows}`)
  const declarative: ProfileDefinition[] = []
  for (const row of rows) {
    const profile = await declarativeDefinitionProfile(db, site, Number(row.id))
    if (profile) declarative.push(profile)
  }
  return [...Object.values(builtinProfiles), ...declarative.sort((a, b) => a.label.localeCompare(b.label, 'es'))]
}
