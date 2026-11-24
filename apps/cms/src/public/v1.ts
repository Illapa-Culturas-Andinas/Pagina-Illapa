import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type CollectionSlug, type Payload } from 'payload'
import { getPublicProjection, record, id, requiredString, optionalString, array, type PublicExtensionProjection } from './projections'
import { fingerprint } from '../editorial/workflow'
import { validateLexical } from '../editorial/lexical'
import { PublicReadError } from './query'
import { isPublicContentV1, type PublicContentV1, publicCollections, type PublicCollection, type PublicLink, type RichNode } from './contract'
export { PublicReadError, parsePublicQuery } from './query'
export type { PublicContentV1, PublicLink, RichNode } from './contract'

function publicationFields(payload: Payload, collection: CollectionSlug): readonly string[] {
  const editorial = payload.collections[collection]?.config.custom?.illapaEditorial
  if (editorial?.routable !== true || !Array.isArray(editorial.contentFields) ||
    !editorial.contentFields.length || !editorial.contentFields.every((field: unknown) => typeof field === 'string')) {
    throw new PublicReadError(503)
  }
  return editorial.contentFields
}

/** One MVCC generation covers route ownership, exact native version and links. */
export async function readPublicContent(payload: Payload, siteId: string, pathname: string): Promise<PublicContentV1> {
  return readWithRetry(payload, siteId, pathname, false) as Promise<PublicContentV1>
}

export function readConfiguredPublicContent(payload: Payload, siteId: string, pathname: string) {
  return readWithRetry(payload, siteId, pathname, true)
}

async function readWithRetry(payload: Payload, siteId: string, pathname: string, extensions: boolean) {
  // A concurrent publication can invalidate a row lock in a repeatable-read
  // snapshot. Retry the entire read with a fresh snapshot, never a partial DTO.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await readPublicContentOnce(payload, siteId, pathname, extensions)
    } catch (error) {
      const cause = error instanceof Error && 'cause' in error ? error.cause : undefined
      if (attempt === 2 || !cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== '40001') throw error
    }
  }
  throw new PublicReadError(503)
}

async function readPublicContentOnce(payload: Payload, siteId: string, pathname: string, extensions: boolean) {
  const req = await createLocalReq({}, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'repeatable read' })
  if (transactionID == null) throw new PublicReadError(503)
  req.transactionID = transactionID
  try {
    const db = payload.db.sessions?.[transactionID]?.db as typeof payload.db.drizzle | undefined
    if (!db) throw new PublicReadError(503)
    const owner = (await db.execute<{ site_id: number; collection: string; document_id: string; version_id: string; content_hash: string }>(sql`
      SELECT s.id AS site_id, c.collection, c.document_id, e.version_id, r.content_hash
      FROM sites s JOIN route_claims c ON c.site_id=s.id
      JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=s.id
      WHERE s.site_id=${siteId} AND s.status='active' AND c.pathname=${pathname} AND c.state='published'
      FOR SHARE OF s, c`)).rows[0]
    const projection = getPublicProjection(owner?.collection)
    if (!owner) throw new PublicReadError(404)
    const collection = owner.collection as CollectionSlug
    const config = Object.hasOwn(payload.collections, collection) ? payload.collections[collection].config.custom : undefined
    const extension: PublicExtensionProjection | undefined = extensions && !projection &&
      config?.illapaEditorial?.routable === true ? config.illapaPublicExtension : undefined
    if (!projection && !extension) throw new PublicReadError(404)
    const fields = publicationFields(payload, collection)
    const versions = await payload.findVersions({ collection, req, overrideAccess: true, where: { id: { equals: owner.version_id }, parent: { equals: owner.document_id } }, limit: 1, depth: 0 })
    const snapshot = versions.docs[0]?.version
    if (!snapshot || id(Reflect.get(snapshot, 'site')) !== String(owner.site_id) ||
      fingerprint(snapshot, fields, owner.site_id) !== owner.content_hash || Reflect.get(snapshot, 'pathname') !== pathname) throw new PublicReadError(503)
    const data = snapshot as unknown as Record<string, unknown>
    const sections = (projection ?? extension)?.sections?.(data) ?? []
    const mediaRows = Array.isArray(data.mediaReferences) ? data.mediaReferences : []
    if (mediaRows.length > 100) throw new PublicReadError(503)
    const imageIds = sections.flatMap(({ block, row }) => block.imageId ? [block.imageId(row)] : [])
    const referenceIds = mediaRows.map(row => record(row) ? id(row.asset) : null)
    if ([...imageIds, ...referenceIds].some(value => value === null)) throw new PublicReadError(503)
    const mediaIds = [...new Set([...imageIds, ...referenceIds] as string[])]
    const media = new Map<string, { kind: string; title: string; alt: string }>()
    if (mediaIds.length) {
      const current = await db.execute<{ id: number; kind: string; title: string; alt: string }>(sql`
        SELECT m.id,m.kind,l.title,l.alt FROM available_media m
        JOIN sites s ON s.id=m.site_id AND s.status='active'
        JOIN media_locales l ON l._parent_id=m.id AND l._locale::text=s.primary_locale::text
        WHERE m.site_id=${owner.site_id} AND m.state='published'
          AND m.id IN (${sql.join(mediaIds.map(value => sql`${value}::integer`), sql`,`)})`)
      for (const row of current.rows) media.set(String(row.id), row)
      if (media.size !== mediaIds.length || imageIds.some(value => media.get(value!)?.kind !== 'image')) throw new PublicReadError(404)
    }
    const links = new Map<string, PublicLink>()
    const rows = await db.execute<{ collection: string; document_id: string; pathname: string; version_id: string; content_hash: string }>(sql`
      SELECT c.collection,c.document_id,c.pathname,e.version_id,r.content_hash
      FROM route_claims c JOIN sites s ON s.id=c.site_id
      JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
        AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
        AND r.version_id=e.version_id AND r.site_id=c.site_id
      WHERE c.site_id=${owner.site_id} AND s.status='active' AND c.state='published'
      AND (EXISTS (SELECT 1 FROM content_links l WHERE l.collection=${owner.collection} AND l.document_id=${owner.document_id}
        AND l.slot='published' AND l.target_collection=c.collection AND l.target_id=c.document_id)
        OR c.pathname='/' OR c.pathname=${pathname} OR ${pathname} LIKE c.pathname || '%')
      LIMIT 201`)
    if (rows.rows.length > 200) throw new PublicReadError(503)
    const byCollection = new Map<PublicCollection, typeof rows.rows>()
    for (const row of rows.rows) {
      const target = getPublicProjection(row.collection)
      if (!target) continue
      const group = byCollection.get(target.collection) ?? []
      group.push(row)
      byCollection.set(target.collection, group)
    }
    // Payload returns exact native versions in one bounded query per collection.
    for (const [collection, targets] of byCollection) {
      const targetFields = publicationFields(payload, collection)
      const versions = await payload.findVersions({ collection, req, overrideAccess: true,
        where: { id: { in: targets.map(row => row.version_id) } }, limit: targets.length, pagination: false, depth: 0 })
      const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
      for (const row of targets) {
        const version = byVersion.get(row.version_id)
        const targetSnapshot = version?.version
        const title = Reflect.get(targetSnapshot ?? {}, 'title')
        if (!targetSnapshot || String(version?.parent) !== row.document_id ||
          fingerprint(targetSnapshot, targetFields, owner.site_id) !== row.content_hash ||
          Reflect.get(targetSnapshot, 'pathname') !== row.pathname || typeof title !== 'string') {
          payload.logger.warn({ msg: 'Published relation snapshot rejected', siteId,
            collection: row.collection, documentId: row.document_id })
          continue
        }
        links.set(`${collection}:${row.document_id}`, { collection, pathname: row.pathname, title })
      }
    }
    const resolve = (value: unknown, fallback?: PublicCollection): PublicLink | null => {
      const relation = record(value) && 'relationTo' in value ? value : null
      const collection = relation?.relationTo ?? fallback, target = id(relation?.value ?? value)
      return getPublicProjection(collection) && target ? links.get(`${collection}:${target}`) ?? null : null
    }
    const rich = (value: unknown): RichNode => {
      validateLexical(value)
      const convert = (node: unknown): unknown => {
        if (!record(node)) return null
        const children = Array.isArray(node.children) ? node.children.map(convert).filter(Boolean) : undefined
        if (node.type === 'link') {
          const doc = record(node.fields) && record(node.fields.doc) ? node.fields.doc : null
          const target = doc ? resolve({ relationTo: doc.relationTo, value: doc.value }) : null
          return target ? { type: 'link', pathname: target.pathname, children } : { type: 'span', children }
        }
        if (node.type === 'text') return { type: 'text', text: node.text, format: node.format }
        return { type: node.type, ...('tag' in node ? { tag: node.tag } : {}),
          ...('listType' in node ? { listType: node.listType, start: node.start } : {}),
          ...('value' in node ? { value: node.value, checked: node.checked } : {}),
          ...(children ? { children } : {}) }
      }
      return convert((value as { root: unknown }).root) as RichNode
    }
    if (extension) {
      const result = await extension.project(data, { db, site: owner.site_id, siteId, pathname, rich, resolve, media, sections, parentLink: null })
      if (!extension.validate(result)) throw new PublicReadError(503)
      await payload.db.commitTransaction(transactionID)
      return result
    }
    if (!projection) throw new PublicReadError(503)
    const publicCollection = projection.collection
    const contextualLinks = array(data.contextualLinks).flatMap(row => { const target = resolve(row.target); return target && typeof row.label === 'string' ? [{ label: row.label, target }] : [] })
    const related: PublicContentV1['related'] = {}
    for (const type of publicCollections) if (type !== collection) related[type] = (Array.isArray(data[type]) ? data[type] : []).flatMap((value: unknown) => resolve(value, type) ? [resolve(value, type)!] : [])
    const highlights = array(data.highlights).flatMap(row => { const target = resolve(row.target); return target ? [{ target, ...(typeof row.caption === 'string' ? { caption: row.caption } : {}) }] : [] })
    const root = [...links.values()].find(link => link.pathname === '/')
    const pathParts = pathname.split('/').filter(Boolean)
    const breadcrumbPaths = ['/', ...pathParts.map((_, at) => '/' + pathParts.slice(0, at + 1).join('/') + '/')]
    let breadcrumbs = breadcrumbPaths.flatMap(path => {
      const link = [...links.values()].find(item => item.pathname === path)
      return link ? [{ pathname: path, title: link.title }] : []
    })
    let parentLink: PublicLink | null = null
    if (projection.parentBreadcrumbs) {
      const ancestors: PublicLink[] = []
      const seen = new Set([owner.document_id])
      let parent = id(data.parent)
      for (let depth = 0; parent; depth++) {
        if (depth >= 20 || seen.has(parent)) throw new PublicReadError(503)
        seen.add(parent)
        const claim = (await db.execute<{ pathname: string }>(sql`
          SELECT pathname FROM route_claims WHERE site_id=${owner.site_id} AND collection=${collection}
          AND document_id=${parent} AND state='published'`)).rows[0]
        if (!claim) break
        const event = (await db.execute<{ version_id: string; content_hash: string }>(sql`
          SELECT e.version_id,r.content_hash FROM route_events e JOIN editorial_revisions r
          ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id AND r.site_id=e.site_id
          WHERE e.site_id=${owner.site_id} AND e.collection=${collection} AND e.document_id=${parent} AND e.pathname=${claim.pathname}
          ORDER BY e.id DESC LIMIT 1`)).rows[0]
        if (!event) throw new PublicReadError(503)
        const version = await payload.findVersions({ collection, req, overrideAccess: true,
          where: { id: { equals: event.version_id }, parent: { equals: parent } }, limit: 1, depth: 0 })
        const ancestor = version.docs[0]?.version
        if (!ancestor || fingerprint(ancestor, fields, owner.site_id) !== event.content_hash ||
          Reflect.get(ancestor, 'pathname') !== claim.pathname || typeof Reflect.get(ancestor, 'title') !== 'string') throw new PublicReadError(503)
        const link: PublicLink = { collection: publicCollection, pathname: claim.pathname, title: Reflect.get(ancestor, 'title') as string }
        if (!parentLink) parentLink = link
        ancestors.unshift(link)
        parent = id(Reflect.get(ancestor, 'parent'))
      }
      const self = { pathname, title: requiredString(data.title) }
      breadcrumbs = [...(root ? [{ pathname: root.pathname, title: root.title }] : []),
        ...ancestors.map(({ pathname: path, title }) => ({ pathname: path, title })), self]
        .filter((item, index, all) => all.findIndex(other => other.pathname === item.pathname) === index)
    }
    const seo = record(data.seo) ? data.seo : {}
    const details = projection.project(data, { rich, resolve, media, parentLink, sections })
    const result = { schemaVersion: 1, siteId, pathname, collection,
      title: requiredString(data.title), summary: requiredString(data.summary), body: rich(data.body),
      seo: { title: requiredString(seo.title), description: requiredString(seo.description), indexIntent: seo.indexIntent,
        ...(optionalString(seo.openGraphTitle) !== undefined ? { openGraphTitle: optionalString(seo.openGraphTitle) } : {}),
        ...(optionalString(seo.openGraphDescription) !== undefined ? { openGraphDescription: optionalString(seo.openGraphDescription) } : {}) },
      breadcrumbs, contextualLinks, related, highlights, details }
    if (!isPublicContentV1(result)) throw new PublicReadError(503)
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}
