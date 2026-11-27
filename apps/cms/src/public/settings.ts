import { snapshotMedia, snapshotVersions } from './read-cache'
import { sql } from '@payloadcms/db-postgres'
import type { CollectionSlug, Payload } from 'payload'
import { PublicReadError } from './query'
import { getPublicProjection, id, record } from './projections'
import { activeSite, publishedSnapshot } from './evidence'
import { imageGeneration } from './image-generation'
import { publicImage } from './media'
import { projectRoute } from './v1'
import { publicSnapshot, type PublicContext } from './snapshot'
import { isPublicSettingsV1, navigationItems, navigationSubItems } from './catalog-contract'

export async function visibleRoute(ctx: PublicContext, siteId: string, pathname: string) {
  try { return await projectRoute(ctx, siteId, pathname) }
  catch (error) {
    if (error instanceof PublicReadError && error.status === 404) return null
    throw error
  }
}

type NavLink = { label: string; pathname: string }

export async function projectSettings(ctx: PublicContext, siteId: string, { navigation: withNavigation = true } = {}) {
  const { id: site, locale, market } = await activeSite(ctx, siteId)
  const { rows: [settings] } = await ctx.db.execute<{ document: string }>(sql`
    SELECT id::text AS document FROM site_settings WHERE site_id=${site} AND _status='published'`)
  if (!settings) throw new PublicReadError(404)
  const { data, version, hash } = await publishedSnapshot(ctx, site, 'site-settings', settings.document)
  // Menus often repeat a destination. Resolve its approved snapshot only once
  // within this request and its consistent DB snapshot.
  const destinations = new Map<string, Promise<string | null>>()
  // Published claims of every well-formed menu target, in one statement. Rows
  // are still validated, in order, by resolveLink; a target missing here has no
  // published claim, exactly as the former per-link lookup found.
  const claims = new Map<string, string>()
  const targets = new Map<string, [string, string]>()
  if (withNavigation) {
    const rowsOf = (value: unknown) => Array.isArray(value) ? value : []
    for (const row of [...rowsOf(data.mainNavigation), ...rowsOf(data.footerNavigation)].flatMap(row => [row, ...(record(row) ? rowsOf(row.subItems) : [])])) {
      const collection = record(row) && record(row.target) ? getPublicProjection(row.target.relationTo)?.collection : undefined
      const target = record(row) && record(row.target) ? id(row.target.value) : null
      if (collection && target) targets.set(`${collection}:${target}`, [collection, target])
    }
    if (targets.size) {
      await ctx.checkBudget()
      const { rows } = await ctx.db.execute<{ collection: string; document_id: string; pathname: string; version_id: string | null }>(sql`
        SELECT c.collection,c.document_id,c.pathname,e.version_id FROM route_claims c
        LEFT JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
          AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
        WHERE c.site_id=${site} AND c.state='published'
        AND (c.collection,c.document_id) IN (${sql.join([...targets.values()].map(([collection, target]) => sql`(${collection}::text,${target}::text)`), sql`,`)})`)
      for (const row of rows) claims.set(`${row.collection}:${row.document_id}`, row.pathname)
      // IO prefetch only: one native version read per collection instead of one
      // per destination. projectRoute still re-reads ownership and verifies
      // parent, site, pathname and hash of whatever version it is given.
      const versions = new Map<string, string[]>()
      for (const row of rows) if (row.version_id) versions.set(row.collection, [...versions.get(row.collection) ?? [], row.version_id])
      for (const [collection, ids] of versions) await snapshotVersions(ctx, collection as CollectionSlug, ids)
    }
  }
  function destination(collection: string, target: string) {
    const key = `${collection}:${target}`
    let pending = destinations.get(key)
    if (!pending) {
      pending = (async () => {
        await ctx.checkBudget()
        const pathname = targets.has(key) ? claims.get(key) : (await ctx.db.execute<{ pathname: string }>(sql`
          SELECT pathname FROM route_claims WHERE site_id=${site} AND collection=${collection}
          AND document_id=${target} AND state='published'`)).rows[0]?.pathname
        return pathname && await visibleRoute(ctx, siteId, pathname) ? pathname : null
      })()
      destinations.set(key, pending)
    }
    return pending
  }
  async function resolveLink(row: unknown): Promise<NavLink | null> {
    await ctx.checkBudget()
    if (!record(row) || typeof row.label !== 'string' || !record(row.target)) throw new PublicReadError(503)
    const model = getPublicProjection(row.target.relationTo)
    const target = id(row.target.value)
    if (!model || !target) return null
    const pathname = await destination(model.collection, target)
    return pathname ? { label: row.label, pathname } : null
  }
  function rows(value: unknown, maximum: number) {
    if (value == null) return []
    if (!Array.isArray(value) || value.length > maximum) throw new PublicReadError(503)
    return value
  }
  async function navigation(value: unknown) {
    const items: (NavLink & { children?: NavLink[] })[] = []
    if (!withNavigation) return items
    for (const row of rows(value, navigationItems)) {
      // An unavailable parent hides its submenu: no orphaned or promoted links.
      const item = await resolveLink(row)
      if (!item) continue
      const children: NavLink[] = []
      for (const child of rows((row as Record<string, unknown>).subItems, navigationSubItems)) {
        const resolved = await resolveLink(child)
        if (resolved) children.push(resolved)
      }
      items.push({ ...item, ...(children.length ? { children } : {}) })
    }
    return items
  }
  const logoId = id(data.logo)
  const media = await snapshotMedia(ctx, site, logoId ? [logoId] : [])
  const logo = logoId && media.get(logoId)?.kind === 'image' ? publicImage({ images: ctx.images, siteId,
    target: { brand: 'logo' }, generation: imageGeneration(siteId, 'brand', version, hash), media, mediaId: logoId }) : null
  const optional = (value: unknown) => value == null ? undefined : value
  const contact = { ...(optional(data.contactName) !== undefined ? { name: data.contactName } : {}),
    ...(optional(data.contactEmail) !== undefined ? { email: data.contactEmail } : {}),
    ...(optional(data.contactPhone) !== undefined ? { phone: data.contactPhone } : {}) }
  const seo = { ...(optional(data.seoTitle) !== undefined ? { title: data.seoTitle } : {}),
    ...(optional(data.seoDescription) !== undefined ? { description: data.seoDescription } : {}),
    ...(optional(data.indexIntent) !== undefined ? { indexIntent: data.indexIntent } : {}) }
  const result = { schemaVersion: 1, siteId, title: data.title, locale, market, logo,
    ...(data.tagline != null ? { tagline: data.tagline } : {}),
    ...(Object.keys(contact).length ? { contact } : {}), ...(Object.keys(seo).length ? { seo } : {}),
    mainNavigation: await navigation(data.mainNavigation), footerNavigation: await navigation(data.footerNavigation) }
  if (!isPublicSettingsV1(result)) throw new PublicReadError(503)
  return result
}

export function readSettings(payload: Payload, siteId: string) {
  return publicSnapshot(payload, ctx => projectSettings(ctx, siteId))
}
