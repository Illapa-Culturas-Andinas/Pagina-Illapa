import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type Payload } from 'payload'
import { contentFields, contentTypes, type ContentType } from '../collections/content/fields'
import { fingerprint } from '../editorial/workflow'
import { validateLexical } from '../editorial/lexical'
import { PublicReadError } from './query'
import { isPublicContentV1, type PublicContentV1, type PublicLink, type RichNode } from './contract'
export { PublicReadError, parsePublicQuery } from './query'
export type { PublicContentV1, PublicLink, RichNode } from './contract'
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): string | null => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null
const types = new Set<string>(contentTypes)
const requiredString = (value: unknown): string => { if (typeof value !== 'string') throw new PublicReadError(503); return value }
const optionalString = (value: unknown): string | undefined => value == null ? undefined : requiredString(value)

/** One MVCC generation covers route ownership, exact native version and links. */
export async function readPublicContent(payload: Payload, siteId: string, pathname: string): Promise<PublicContentV1> {
  const req = await createLocalReq({}, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'repeatable read' })
  if (transactionID == null) throw new PublicReadError(503)
  req.transactionID = transactionID
  try {
    const db = payload.db.sessions?.[transactionID]?.db as typeof payload.db.drizzle | undefined
    if (!db) throw new PublicReadError(503)
    const owner = (await db.execute<{ site_id: number; collection: ContentType; document_id: string; version_id: string; content_hash: string }>(sql`
      SELECT s.id AS site_id, c.collection, c.document_id, e.version_id, r.content_hash
      FROM sites s JOIN route_claims c ON c.site_id=s.id
      JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=s.id
      WHERE s.site_id=${siteId} AND s.status='active' AND c.pathname=${pathname} AND c.state='published'
      FOR SHARE OF s, c`)).rows[0]
    if (!owner || !types.has(owner.collection)) throw new PublicReadError(404)
    const versions = await payload.findVersions({ collection: owner.collection, req, overrideAccess: true, where: { id: { equals: owner.version_id }, parent: { equals: owner.document_id } }, limit: 1, depth: 0 })
    const snapshot = versions.docs[0]?.version
    const fields = contentFields(owner.collection).map(field => 'name' in field ? field.name : '')
    if (!snapshot || fingerprint(snapshot, fields, owner.site_id) !== owner.content_hash || Reflect.get(snapshot, 'pathname') !== pathname) throw new PublicReadError(503)
    const data = snapshot as unknown as Record<string, unknown>
    if (data.sections != null && !Array.isArray(data.sections)) throw new PublicReadError(503)
    const sections: unknown[] = Array.isArray(data.sections) ? data.sections : []
    const mediaRows = Array.isArray(data.mediaReferences) ? data.mediaReferences : []
    if (sections.length > 100 || mediaRows.length > 100) throw new PublicReadError(503)
    const imageIds = sections.filter(row => record(row) && row.blockType === 'governed-image').map(row => id((row as Record<string, unknown>).image))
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
    const rows = await db.execute<{ collection: ContentType; document_id: string; pathname: string; version_id: string; content_hash: string }>(sql`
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
    const byCollection = new Map<ContentType, typeof rows.rows>()
    for (const row of rows.rows) if (types.has(row.collection)) {
      const group = byCollection.get(row.collection) ?? []
      group.push(row)
      byCollection.set(row.collection, group)
    }
    // Payload returns exact native versions in one bounded query per collection.
    for (const [collection, targets] of byCollection) {
      const versions = await payload.findVersions({ collection, req, overrideAccess: true,
        where: { id: { in: targets.map(row => row.version_id) } }, limit: targets.length, pagination: false, depth: 0 })
      const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
      const targetFields = contentFields(collection).map(field => 'name' in field ? field.name : '')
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
    const resolve = (value: unknown, fallback?: ContentType): PublicLink | null => {
      const relation = record(value) && 'relationTo' in value ? value : null
      const collection = relation?.relationTo ?? fallback, target = id(relation?.value ?? value)
      return typeof collection === 'string' && types.has(collection) && target ? links.get(`${collection}:${target}`) ?? null : null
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
    const array = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(record) : []
    const contextualLinks = array(data.contextualLinks).flatMap(row => { const target = resolve(row.target); return target && typeof row.label === 'string' ? [{ label: row.label, target }] : [] })
    const related: PublicContentV1['related'] = {}
    for (const type of contentTypes) if (type !== owner.collection) related[type] = (Array.isArray(data[type]) ? data[type] : []).flatMap((value: unknown) => resolve(value, type) ? [resolve(value, type)!] : [])
    const highlights = array(data.highlights).flatMap(row => { const target = resolve(row.target); return target ? [{ target, ...(typeof row.caption === 'string' ? { caption: row.caption } : {}) }] : [] })
    const root = [...links.values()].find(link => link.pathname === '/')
    const pathParts = pathname.split('/').filter(Boolean)
    const breadcrumbPaths = ['/', ...pathParts.map((_, at) => '/' + pathParts.slice(0, at + 1).join('/') + '/')]
    let breadcrumbs = breadcrumbPaths.flatMap(path => {
      const link = [...links.values()].find(item => item.pathname === path)
      return link ? [{ pathname: path, title: link.title }] : []
    })
    let destinationParent: PublicLink | null = null
    if (owner.collection === 'destinations') {
      const ancestors: PublicLink[] = []
      const seen = new Set([owner.document_id])
      let parent = id(data.parent)
      for (let depth = 0; parent; depth++) {
        if (depth >= 20 || seen.has(parent)) throw new PublicReadError(503)
        seen.add(parent)
        const claim = (await db.execute<{ pathname: string }>(sql`
          SELECT pathname FROM route_claims WHERE site_id=${owner.site_id} AND collection='destinations'
          AND document_id=${parent} AND state='published'`)).rows[0]
        if (!claim) break
        const event = (await db.execute<{ version_id: string; content_hash: string }>(sql`
          SELECT e.version_id,r.content_hash FROM route_events e JOIN editorial_revisions r
          ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id AND r.site_id=e.site_id
          WHERE e.site_id=${owner.site_id} AND e.collection='destinations' AND e.document_id=${parent} AND e.pathname=${claim.pathname}
          ORDER BY e.id DESC LIMIT 1`)).rows[0]
        if (!event) throw new PublicReadError(503)
        const version = await payload.findVersions({ collection: 'destinations', req, overrideAccess: true,
          where: { id: { equals: event.version_id }, parent: { equals: parent } }, limit: 1, depth: 0 })
        const ancestor = version.docs[0]?.version
        if (!ancestor || fingerprint(ancestor, contentFields('destinations').map(field => 'name' in field ? field.name : ''), owner.site_id) !== event.content_hash ||
          Reflect.get(ancestor, 'pathname') !== claim.pathname || typeof Reflect.get(ancestor, 'title') !== 'string') throw new PublicReadError(503)
        const link: PublicLink = { collection: 'destinations', pathname: claim.pathname, title: Reflect.get(ancestor, 'title') as string }
        if (!destinationParent) destinationParent = link
        ancestors.unshift(link)
        parent = id(Reflect.get(ancestor, 'parent'))
      }
      const self = { pathname, title: requiredString(data.title) }
      breadcrumbs = [...(root ? [{ pathname: root.pathname, title: root.title }] : []),
        ...ancestors.map(({ pathname: path, title }) => ({ pathname: path, title })), self]
        .filter((item, index, all) => all.findIndex(other => other.pathname === item.pathname) === index)
    }
    const seo = record(data.seo) ? data.seo : {}
    const details: Record<string, unknown> = {}
    if (owner.collection === 'tours') Object.assign(details, { durationDays: data.durationDays,
      ...(optionalString(data.difficulty) !== undefined ? { difficulty: optionalString(data.difficulty) } : {}),
      itinerary: array(data.itinerary).map(row => ({ stage: row.stage, title: row.title, description: rich(row.description) })),
      inclusions: array(data.inclusions).map(row => row.item), exclusions: array(data.exclusions).map(row => row.item),
      faq: array(data.faq).map(row => ({ question: row.question, answer: row.answer })) })
    if (owner.collection === 'destinations') Object.assign(details, { geographicDescription: data.geographicDescription, parent: destinationParent })
    if (owner.collection === 'experiences') details.activityIdentity = data.activityIdentity
    if (owner.collection === 'articles') Object.assign(details, { primaryTopic: data.primaryTopic, searchIntent: data.searchIntent, authorName: data.authorName,
      editorialKind: data.editorialKind, sources: array(data.sources).map(row => ({ label: row.label, url: row.url, consultedAt: row.consultedAt })),
      ...(optionalString(data.reviewedAt) !== undefined ? { reviewedAt: optionalString(data.reviewedAt) } : {}),
      ...(optionalString(data.contentUpdatedAt) !== undefined ? { contentUpdatedAt: optionalString(data.contentUpdatedAt) } : {}) })
    if (owner.collection === 'pages') Object.assign(details, { pageKind: data.pageKind,
      sections: sections.map((value): Record<string, unknown> => {
        if (!record(value)) throw new PublicReadError(503)
        const row = value
        if (row.blockType === 'prose') return { type: 'prose', heading: row.heading, body: rich(row.body) }
        if (row.blockType === 'selection') return { type: 'selection', heading: row.heading, items: (Array.isArray(row.items) ? row.items : []).flatMap((item: unknown) => resolve(item) ? [resolve(item)!] : []) }
        if (row.blockType === 'governed-image') {
          const image = media.get(id(row.image) ?? '')
          if (!image) throw new PublicReadError(404)
          return { type: 'governed-image', heading: row.heading, image: { title: image.title, alt: image.alt } }
        }
        throw new PublicReadError(503)
      }) })
    const result = { schemaVersion: 1, siteId, pathname, collection: owner.collection,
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
