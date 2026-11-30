import type { CollectionSlug } from 'payload'
import type { PublicContext } from './snapshot'
import { availableMedia, type MediaRow } from './media'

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
