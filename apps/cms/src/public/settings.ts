import { sql } from '@payloadcms/db-postgres'
import type { CollectionSlug, Payload } from 'payload'
import { settingsLinkKind } from '../collections/siteSettingsPolicy'
import { isLegacyCollection } from '../migration/legacy/map'
import { validateExternalLink } from '../../../../packages/contracts/components-v1.ts'
import { footerColumnLimit, footerLinkLimit, isPublicSettingsV2, socialNetworks,
  type PublicSettingsItem, type PublicSettingsLink } from '../../../../packages/contracts/public-settings-v2.ts'
import { isPublicSettingsV1, navigationItems, navigationSubItems } from './catalog-contract'
import { activeSite, publishedSnapshot } from './evidence'
import { imageGeneration } from './image-generation'
import { publicImage } from './media'
import { getPublicProjection, id, record } from './projections'
import { PublicReadError } from './query'
import { snapshotMedia, snapshotVersions } from './read-cache'
import { publicSnapshot, type PublicContext } from './snapshot'
import { publishedCategoryPath } from './term'
import { projectRoute } from './v1'
import { pageV2Variant } from './v2'

export async function visibleRoute(ctx: PublicContext, siteId: string, pathname: string) {
  try { return await projectRoute(ctx, siteId, pathname) }
  catch (error) {
    if (error instanceof PublicReadError && error.status === 404) return null
    throw error
  }
}

type Row = Record<string, unknown>
function rows(value: unknown, maximum: number): Row[] {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > maximum || !value.every(record)) throw new PublicReadError(503)
  return value
}
function text(value: unknown) {
  if (typeof value !== 'string') throw new PublicReadError(503)
  return value
}
const optional = (value: unknown) => value == null ? undefined : value
function externalURL(ctx: PublicContext, siteId: string, value: unknown, source: 'menu' | 'social') {
  try {
    const url = validateExternalLink(value)
    if (url.length <= 2000) return url
  } catch { /* Skip the link if the current URL policy rejects it. */ }
  ctx.payload.logger.warn({ msg: 'Published settings external link omitted', siteId, source })
  return null
}

async function readSnapshot(ctx: PublicContext, siteId: string, modern: boolean) {
  const { id: site, locale, market } = await activeSite(ctx, siteId)
  const { rows: [settings] } = await ctx.db.execute<{ document: string }>(sql`
    SELECT id::text AS document FROM site_settings WHERE site_id=${site} AND _status='published'`)
  if (!settings) throw new PublicReadError(404)
  const { data, version, hash } = await publishedSnapshot(ctx, site, 'site-settings', settings.document)
  const media = await snapshotMedia(ctx, site, [id(data.logo), modern ? id(data.favicon) : null].filter(value => value !== null))
  function image(brand: 'logo' | 'favicon') {
    const mediaId = id(data[brand])
    return mediaId && media.get(mediaId)?.kind === 'image' ? publicImage({ images: ctx.images, siteId,
      // Preserve existing logo URLs. A favicon has its own cache identity.
      target: { brand }, generation: imageGeneration(siteId, brand === 'logo' ? 'brand' : 'brand:favicon', version, hash), media, mediaId }) : null
  }
  const contact = { name: optional(data.contactName), email: optional(data.contactEmail), phone: optional(data.contactPhone),
    ...(modern ? { whatsapp: optional(data.contactWhatsapp), address: optional(data.contactAddress) } : {}) }
  const seo = { title: optional(data.seoTitle), description: optional(data.seoDescription), indexIntent: optional(data.indexIntent) }
  const supplied = (object: Record<string, unknown>) => Object.values(object).some(value => value !== undefined)
  return { site, data, image, base: { siteId, title: data.title, locale, market, logo: image('logo'),
    ...(data.tagline != null ? { tagline: data.tagline } : {}),
    ...(supplied(contact) ? { contact } : {}), ...(supplied(seo) ? { seo } : {}) } }
}

function pageTarget(row: Row) {
  if (row.hidden === true || settingsLinkKind(row) !== 'page' || !record(row.target)) return null
  const model = getPublicProjection(row.target.relationTo)
  const target = id(row.target.value)
  return model && target ? { collection: model.collection, target, key: `${model.collection}:${target}` } : null
}

async function navigationProjection(ctx: PublicContext, siteId: string, site: number, data: Row, modern: boolean, enabled: boolean) {
  const main = enabled ? rows(data.mainNavigation, navigationItems) : []
  const footer = enabled ? rows(data.footerNavigation, navigationItems) : []
  const columns = enabled && modern ? rows(data.footerColumns, footerColumnLimit) : []
  const targets = new Map<string, NonNullable<ReturnType<typeof pageTarget>>>()
  for (const row of [...main, ...footer].filter(row => row.hidden !== true).flatMap(row => [row, ...rows(row.subItems, navigationSubItems)])
    .concat(columns.flatMap(column => rows(column.links, footerLinkLimit)))) {
    const target = pageTarget(row)
    if (target) targets.set(target.key, target)
  }
  // Batch claims and native version prefetch, then replay the attested route
  // per distinct destination. The public read uses one database snapshot.
  const claims = new Map<string, string>()
  if (targets.size) {
    await ctx.checkBudget()
    const { rows: claimed } = await ctx.db.execute<{ collection: string; document_id: string; pathname: string; version_id: string | null }>(sql`
      SELECT c.collection,c.document_id,c.pathname,e.version_id FROM route_claims c
      LEFT JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
        AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      WHERE c.site_id=${site} AND c.state='published'
      AND (c.collection,c.document_id) IN (${sql.join([...targets.values()].map(({ collection, target }) => sql`(${collection}::text,${target}::text)`), sql`,`)})`)
    const versions = new Map<CollectionSlug, string[]>()
    for (const row of claimed) {
      claims.set(`${row.collection}:${row.document_id}`, row.pathname)
      const collection = row.collection as CollectionSlug
      if (row.version_id) versions.set(collection, [...versions.get(collection) ?? [], row.version_id])
    }
    for (const [collection, ids] of versions) await snapshotVersions(ctx, collection, ids)
    // ADR-007 §2.8: an entry naming a former document follows its transferred route.
    const moved = [...targets.values()].filter(({ collection, key }) => isLegacyCollection(collection) && !claims.has(key))
    if (moved.length) {
      const { rows: transferred } = await ctx.db.execute<{ legacy_collection: string; legacy_id: string; pathname: string }>(sql`
        SELECT m.legacy_collection, m.legacy_id, c.pathname FROM legacy_content_map m
        JOIN route_claims c ON c.site_id=${site} AND c.collection='pages' AND c.document_id=m.page_id AND c.state='published'
        WHERE m.state='transferred' AND m.site_id=${site}
        AND (m.legacy_collection,m.legacy_id) IN (${sql.join(moved.map(({ collection, target }) => sql`(${collection}::text,${target}::text)`), sql`,`)})`)
      for (const row of transferred) claims.set(`${row.legacy_collection}:${row.legacy_id}`, row.pathname)
    }
  }

  const destinations = new Map<string, string | null>()
  async function resolveLink(row: Row): Promise<PublicSettingsLink | null> {
    await ctx.checkBudget()
    if (row.hidden === true) return null
    const kind = settingsLinkKind(row)
    if (kind === 'group' || !modern && kind !== 'page') return null
    const label = text(row.label)
    if (kind === 'external') {
      const url = externalURL(ctx, siteId, row.externalUrl, 'menu')
      return url ? { kind, label, url } : null
    }
    const page = pageTarget(row)
    if (page) {
      if (!destinations.has(page.key)) {
        const pathname = claims.get(page.key)
        let available = false
        if (pathname && modern && page.collection === 'pages') {
          try { available = !!await projectRoute(ctx, siteId, pathname, false, pageV2Variant) }
          catch (error) {
            if (!(error instanceof PublicReadError) || error.status !== 404) throw error
          }
        } else if (pathname) available = !!await visibleRoute(ctx, siteId, pathname)
        destinations.set(page.key, available ? pathname! : null)
      }
      const pathname = destinations.get(page.key)
      return pathname ? { kind: 'page', label, pathname } : null
    }
    if (kind === 'category' && record(row.target) && row.target.relationTo === 'categories') {
      const target = id(row.target.value)
      if (!target) return null
      const key = `categories:${target}`
      if (!destinations.has(key)) destinations.set(key, await publishedCategoryPath(ctx, siteId, site, target))
      const pathname = destinations.get(key)
      return pathname ? { kind, label, pathname } : null
    }
    return null
  }
  async function links(value: Row[]) {
    const items: PublicSettingsLink[] = []
    for (const row of value) {
      const link = await resolveLink(row)
      if (link) items.push(link)
    }
    return items
  }
  async function menu(value: Row[]) {
    const items: PublicSettingsItem[] = []
    for (const row of value) {
      if (row.hidden === true) continue
      const kind = settingsLinkKind(row)
      const group = modern && kind === 'group'
      const item = group ? null : await resolveLink(row)
      // An invalid external parent loses its link while its valid children remain reachable.
      if (!group && !item && !(modern && kind === 'external')) continue
      const children = await links(rows(row.subItems, navigationSubItems))
      if (item) items.push({ ...item, ...(children.length ? { children } : {}) })
      else if (children.length) items.push({ kind: 'group', label: text(row.label), children })
    }
    return items
  }
  const footerColumns = []
  for (const column of columns) {
    const visible = await links(rows(column.links, footerLinkLimit))
    if (visible.length) footerColumns.push({ heading: text(column.heading), links: visible })
  }
  return { mainNavigation: await menu(main), footerNavigation: await menu(footer), footerColumns }
}

export async function projectSettings(ctx: PublicContext, siteId: string, { navigation = true } = {}) {
  const { site, data, base } = await readSnapshot(ctx, siteId, false)
  const { mainNavigation, footerNavigation } = await navigationProjection(ctx, siteId, site, data, false, navigation)
  const plain = (items: PublicSettingsItem[]) => items.flatMap(item =>
    item.kind === 'page' ? [{ label: item.label, pathname: item.pathname,
      ...(item.children ? { children: item.children.flatMap(child => child.kind === 'page' ? [{ label: child.label, pathname: child.pathname }] : []) } : {}) }] : [])
  const result = { schemaVersion: 1, ...base, mainNavigation: plain(mainNavigation), footerNavigation: plain(footerNavigation) }
  if (!isPublicSettingsV1(result)) throw new PublicReadError(503)
  return result
}

export async function projectSettingsV2(ctx: PublicContext, siteId: string, { navigation = true } = {}) {
  const { site, data, base, image } = await readSnapshot(ctx, siteId, true)
  const result = { schemaVersion: 2, ...base, favicon: image('favicon'),
    ...(data.brandTone != null ? { brandTone: data.brandTone } : {}), ...(data.headerMode != null ? { headerMode: data.headerMode } : {}),
    socialLinks: rows(data.socialLinks, socialNetworks.length).flatMap(row => {
      const url = externalURL(ctx, siteId, row.externalUrl, 'social')
      return url ? [{ network: row.network, url }] : []
    }),
    ...await navigationProjection(ctx, siteId, site, data, true, navigation) }
  if (!isPublicSettingsV2(result)) throw new PublicReadError(503)
  return result
}

export function readSettings(payload: Payload, siteId: string, context?: PublicContext) {
  return publicSnapshot(payload, ctx => projectSettings(ctx, siteId), context)
}

export function readSettingsV2(payload: Payload, siteId: string) {
  return publicSnapshot(payload, ctx => projectSettingsV2(ctx, siteId))
}
