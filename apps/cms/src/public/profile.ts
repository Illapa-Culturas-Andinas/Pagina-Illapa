import { isPublicProfileV2, type PublicProfileValueV2, type PublicProfileV2, type PublicProfileRowV2, type PublicProfileScalarV2, type PublicProfileLinkV2 } from '../../../../packages/contracts/public-profile-v2.ts'
import type { RichNode, PublicLink } from './contract'
import type { PublicContext } from './snapshot'
import { resolvePageProfile } from '../profiles/resolve.ts'
import type { ProfileDefinition, ProfileField, ScalarField } from '../profiles/model'
import { parseProfileData } from '../profiles/validate.ts'
import { PublicReadError } from './query.ts'
import { exposedVersions } from './declarative-exposure.ts'
import { sql } from '@payloadcms/db-postgres'
import { snapshotVersions } from './read-cache.ts'
import { verifiesFingerprint } from '../editorial/fingerprint.ts'

const profiles = new WeakMap<object, { definition: ProfileDefinition; data: Record<string, unknown>; exposed: boolean }>()

/** Geographic references are checked against their published evidence, never
 * the working revision of the related page. A later incompatible publication
 * removes this optional relation, while corrupt evidence still fails closed. */
async function publishedDestination(ctx: PublicContext, site: number, id: unknown) {
  await ctx.checkBudget()
  const { rows: [proof] } = await ctx.db.execute<{ document_id: string; version_id: string; content_hash: string; fingerprint_algorithm: string }>(sql`
    SELECT c.document_id,e.version_id,r.content_hash,r.fingerprint_algorithm FROM route_claims c
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
      AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=c.site_id
    WHERE c.site_id=${site} AND c.collection='pages' AND c.document_id=${String(id)} AND c.state='published'`)
  if (!proof) return false
  const version = (await snapshotVersions(ctx, 'pages', [proof.version_id])).docs[0]
  const fields = ctx.payload.collections.pages.config.custom?.illapaEditorial?.contentFields
  if (!version || !fields || String(version.parent) !== proof.document_id ||
    String(version.version.site) !== String(site) || !verifiesFingerprint(version.version, fields, site, proof)) throw new PublicReadError(503)
  return version.version.pageKind === 'destination'
}

export async function preparePublicProfile(ctx: PublicContext, site: number, data: Record<string, unknown>) {
  try {
    const definition = await resolvePageProfile(ctx.db, site, data, 'public')
    if (definition.fields.length && data.profileVersion !== definition.version) throw new Error('Profile schema version mismatch')
    const parsed = parseProfileData(definition, data.profileData, true)
    const exposed = definition.definition === null || (await exposedVersions(ctx, site, definition.key.slice('declarative:'.length))).includes(definition.definition)
    const projected = { ...(parsed.data ?? {}) }
    if (definition.pageKind === 'destination' && projected.parent != null && !await publishedDestination(ctx, site, projected.parent)) delete projected.parent
    profiles.set(data, { definition, data: projected, exposed })
  } catch { throw new PublicReadError(503) }
}

export function projectPublicProfile(data: object, context: { rich: (value: unknown) => RichNode; resolve: (value: unknown, fallback?: 'pages') => PublicLink | null }): PublicProfileV2 | undefined {
  const prepared = profiles.get(data)
  if (!prepared) throw new PublicReadError(503)
  if (!prepared.exposed) return undefined
  const scalar = (field: ScalarField, input: unknown): PublicProfileScalarV2 | PublicProfileLinkV2 | RichNode | null => {
    if (field.kind === 'rich') return context.rich(input)
    if (field.kind === 'page') {
      const target = context.resolve(input, 'pages')
      return target ? { pathname: target.pathname, title: target.title } : null
    }
    return input as string | number | boolean
  }
  const projectRow = (fields: readonly ScalarField[], input: Record<string, unknown>): PublicProfileRowV2 =>
    Object.fromEntries(fields.flatMap(field => {
      if (field.public === false || input[field.key] == null) return []
      const value = scalar(field, input[field.key])
      return value === null ? [] : [[field.key, value]]
    }))
  const project = (fields: readonly ProfileField[], input: Record<string, unknown>): Record<string, PublicProfileValueV2> =>
    Object.fromEntries(fields.flatMap(field => {
      const value = input[field.key]
      if (field.public === false || value == null) return []
      const projected = field.kind === 'list' ? (value as Record<string, unknown>[]).map(item => projectRow(field.fields, item))
        : field.kind === 'group' ? projectRow(field.fields, value as Record<string, unknown>) : scalar(field, value)
      return projected == null ? [] : [[field.key, projected]]
    }))
  const result = { key: prepared.definition.key, kind: prepared.definition.pageKind, version: prepared.definition.version,
    data: project(prepared.definition.fields, prepared.data) }
  if (!isPublicProfileV2(result)) throw new PublicReadError(503)
  return result
}
