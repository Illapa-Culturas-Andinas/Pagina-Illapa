import { sql } from '@payloadcms/db-postgres'
import type { PublicContext } from './snapshot'
import { isLegacyCollection, type LegacyCollection } from '../migration/legacy/map.ts'

/** ADR-007 §2.8 · compatibility projection of the frozen contract v1.
 *
 * After the attested transfer of a route (ADR-007 M2/M3, legacy_content_map
 * state 'transferred') the route belongs to the page that replaces a former
 * document. v1 keeps its semantics: that page is projected as the former
 * document (discriminant, identity in links and filters, DTO), from the page's
 * own approved snapshot and evidence. Nothing here is written. */
export type FormerIdentity = {
  collection: LegacyCollection
  id: string
  /** Page version created from the legacy published version, and that legacy evidence. */
  pageVersion: string | null
  legacyVersion: string | null
  legacyHash: string | null
}

/** Former identities of the given pages, read in the public snapshot. */
export async function formerIdentities(ctx: Pick<PublicContext, 'db' | 'checkBudget'>, pages: readonly string[]): Promise<Map<string, FormerIdentity>> {
  const ids = [...new Set(pages)].filter(id => /^[1-9][0-9]*$/.test(id))
  const formers = new Map<string, FormerIdentity>()
  if (!ids.length) return formers
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<{ page_id: string; legacy_collection: string; legacy_id: string; page_version: string | null
    legacy_published_version: string | null; legacy_content_hash: string | null }>(sql`
    SELECT page_id, legacy_collection, legacy_id, page_version, legacy_published_version, legacy_content_hash
    FROM legacy_content_map WHERE state = 'transferred' AND page_id IN (${sql.join(ids.map(id => sql`${id}`), sql`,`)})`)
  for (const row of rows) {
    if (!isLegacyCollection(row.legacy_collection)) continue
    formers.set(row.page_id, { collection: row.legacy_collection, id: row.legacy_id, pageVersion: row.page_version,
      legacyVersion: row.legacy_published_version, legacyHash: row.legacy_content_hash })
  }
  return formers
}

/** Link identity in v1: a page that replaces a former document keeps the former key. */
export function compatKey(formers: ReadonlyMap<string, FormerIdentity>, collection: string, id: string): string {
  const former = collection === 'pages' ? formers.get(id) : undefined
  return former ? `${former.collection}:${former.id}` : `${collection}:${id}`
}
