import type { CollectionSlug } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import type { PublicContext } from './snapshot'
import { availableMedia, type MediaRow } from './media'
import { PublicReadError } from './query'
import { isTemplateStructure, type TemplateStructure } from '../editorial/composition/model'
import type { LinkedTemplate } from '../editorial/composition/resolve'

export type NativeVersion = { id: number | string; parent?: unknown; version: Record<string, unknown> }
export type ReadCache = { versions: Map<string, NativeVersion | null>; media: Map<string, MediaRow | null> }
const cache = (ctx: PublicContext) => ctx.readCache ??= { versions: new Map(), media: new Map() }
function boundedSet<T>(values: Map<string, T>, key: string, value: T) {
  if (values.size >= 512) values.delete(values.keys().next().value!)
  values.set(key, value)
}

/** Evidence is still checked by every consumer. Only native IO is shared,
 * inside one MVCC attempt; neither versions nor misses survive a request. */
export async function snapshotVersions(ctx: PublicContext, collection: CollectionSlug, ids: string[]) {
  const values = cache(ctx).versions
  const key = (id: string) => `${collection}:${id}`
  const resolved = new Map(ids.map(id => [id, values.get(key(id)) ?? null]))
  const missing = [...new Set(ids)].filter(id => !values.has(key(id)))
  if (missing.length) {
    await ctx.checkBudget()
    const result = await ctx.payload.findVersions({ collection, req: ctx.req, overrideAccess: true,
      where: { id: { in: missing } }, pagination: false, limit: missing.length, depth: 0 })
    const found = new Map((result.docs as unknown as NativeVersion[]).map(row => [String(row.id), row]))
    if (collection === 'pages') await attachCompositions(ctx, [...found.values()])
    for (const id of missing) {
      const value = found.get(id) ?? null
      boundedSet(values, key(id), value)
      resolved.set(id, value)
    }
  }
  return { docs: ids.flatMap(id => resolved.get(id) ?? []) }
}

export async function snapshotMedia(ctx: PublicContext, site: number, ids: string[]) {
  const values = cache(ctx).media
  const key = (id: string) => `${site}:${id}`
  const resolved = new Map(ids.map(id => [id, values.get(key(id)) ?? null]))
  const missing = [...new Set(ids)].filter(id => !values.has(key(id)))
  if (missing.length) {
    const found = await availableMedia(ctx.db, site, missing)
    for (const id of missing) {
      const value = found.get(id) ?? null
      boundedSet(values, key(id), value)
      resolved.set(id, value)
    }
  }
  return new Map(ids.flatMap(id => { const value = resolved.get(id); return value ? [[id, value] as const] : [] }))
}

/** TER-46/47 · Composition of each page snapshot read here: page identity and
 * version, and the latest publication of its linked template, read in the same
 * MVCC snapshot as the page. Keyed by the snapshot object itself, so a
 * projection can only resolve the page it actually verified. */
export type PageComposition = { page: string; version: string; template: LinkedTemplate | null }
const compositions = new WeakMap<object, PageComposition>()
export const compositionOf = (data: object): PageComposition | undefined => compositions.get(data)

/** Verified template structures by `id:version:hash`. A publication is immutable
 * (DB trigger), and the current version is re-read inside every request's
 * snapshot, so an entry can never serve a superseded structure. Publishing a
 * template additionally evicts that template's entries (invalidateTemplateCache). */
const structures = new Map<string, TemplateStructure>()
const templateKey = (template: number | string, version: number, hash: string) => `${template}:${version}:${hash}`
export function invalidateTemplateCache(template: number) {
  for (const key of [...structures.keys()]) if (key.startsWith(`${template}:`)) structures.delete(key)
}
export const templateCacheSize = () => structures.size

const positive = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value
  : typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null

async function attachCompositions(ctx: PublicContext, rows: NativeVersion[]) {
  const linked = [...new Set(rows.map(row => positive(row.version?.template)).filter((value): value is number => value !== null))]
  const current = new Map<number, { version: number; hash: string }>()
  if (linked.length) {
    await ctx.checkBudget()
    const { rows: latest } = await ctx.db.execute<{ template_id: number; version: number; structure_hash: string; intact: boolean }>(sql`
      SELECT DISTINCT ON (template_id) template_id, version, structure_hash,
        structure_hash = encode(sha256(convert_to(structure::text, 'UTF8')), 'hex') AS intact
      FROM template_publications WHERE template_id IN (${sql.join(linked.map(value => sql`${value}`), sql`,`)})
      ORDER BY template_id, version DESC`)
    for (const row of latest) {
      if (!row.intact) throw new PublicReadError(503)
      current.set(Number(row.template_id), { version: Number(row.version), hash: row.structure_hash })
    }
    const misses = [...current.entries()].filter(([id, item]) => !structures.has(templateKey(id, item.version, item.hash)))
    if (misses.length) {
      const { rows: loaded } = await ctx.db.execute<{ template_id: number; version: number; structure_hash: string; structure: unknown }>(sql`
        SELECT template_id, version, structure_hash, structure FROM template_publications
        WHERE (template_id, version) IN (${sql.join(misses.map(([id, item]) => sql`(${id}, ${item.version})`), sql`,`)})`)
      for (const row of loaded) {
        if (!isTemplateStructure(row.structure)) throw new PublicReadError(503)
        if (structures.size >= 256) structures.delete(structures.keys().next().value!)
        structures.set(templateKey(row.template_id, Number(row.version), row.structure_hash), row.structure)
      }
    }
  }
  for (const row of rows) {
    if (!row.version || typeof row.version !== 'object') continue
    const id = positive(row.version.template)
    let template: LinkedTemplate | null = null
    if (id !== null) {
      const latest = current.get(id)
      const structure = latest ? structures.get(templateKey(id, latest.version, latest.hash)) : undefined
      // A published page always links a published template; anything else is corrupt.
      if (!latest || !structure) throw new PublicReadError(503)
      template = { id: String(id), version: latest.version, structure }
    }
    compositions.set(row.version, { page: String(row.parent), version: String(row.id), template })
  }
}
