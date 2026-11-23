import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type Payload } from 'payload'
import { contentFields, contentTypes, type ContentType } from '../collections/content/fields'
import { fingerprint } from '../editorial/workflow'
import { validateLexical } from '../editorial/lexical'
import { PublicReadError } from './query'
export { PublicReadError, parsePublicQuery } from './query'

export type PublicLink = { collection: ContentType; pathname: string; title: string }
type RichNode = { type: string; children?: RichNode[]; text?: string; format?: number; tag?: string; pathname?: string; listType?: string; start?: number; value?: number; checked?: boolean }
type PublicDetails = {
  tours: { durationDays: number; difficulty?: string; itinerary: { stage: number; title: string; description: RichNode }[]; inclusions: string[]; exclusions: string[]; faq: { question: string; answer: string }[] }
  destinations: { geographicDescription: string; parent: PublicLink | null }
  experiences: { activityIdentity: string }
  articles: { primaryTopic: string; searchIntent: string; authorName: string; editorialKind: string; sources: { label: string; url: string; consultedAt: string }[]; reviewedAt?: string; contentUpdatedAt?: string }
  pages: { pageKind: string; sections: ({ type: 'prose'; heading: string; body: RichNode } | { type: 'selection'; heading: string; items: PublicLink[] })[] }
}
type PublicCommonV1 = {
  schemaVersion: 1; siteId: string; pathname: string
  title: string; summary: string; body: RichNode
  seo: { title: string; description: string; indexIntent: 'noindex' | 'index'; openGraphTitle?: string; openGraphDescription?: string }
  breadcrumbs: { pathname: string; title: string }[]
  contextualLinks: { label: string; target: PublicLink }[]
  related: Partial<Record<ContentType, PublicLink[]>>
  highlights: { caption?: string; target: PublicLink }[]
}
export type PublicContentV1 = { [K in ContentType]: PublicCommonV1 & { collection: K; details: PublicDetails[K] } }[ContentType]
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): string | null => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null
const types = new Set<string>(contentTypes)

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
    const links = new Map<string, PublicLink>()
    const rows = await db.execute<{ collection: ContentType; document_id: string; pathname: string }>(sql`
      SELECT c.collection,c.document_id,c.pathname FROM route_claims c JOIN sites s ON s.id=c.site_id
      WHERE c.site_id=${owner.site_id} AND s.status='active' AND c.state='published'
      AND (EXISTS (SELECT 1 FROM content_links l WHERE l.collection=${owner.collection} AND l.document_id=${owner.document_id}
        AND l.slot='published' AND l.target_collection=c.collection AND l.target_id=c.document_id)
        OR c.pathname='/' OR c.pathname=${pathname} OR ${pathname} LIKE c.pathname || '%')`)
    for (const row of rows.rows) if (types.has(row.collection)) links.set(`${row.collection}:${row.document_id}`, { collection: row.collection, pathname: row.pathname, title: '' })
    // Titles come from exact published versions, never current drafts.
    for (const [key, link] of links) {
      const [collection, documentId] = key.split(':') as [ContentType, string]
      const event = (await db.execute<{ version_id: string; content_hash: string }>(sql`
        SELECT e.version_id,r.content_hash FROM route_events e JOIN editorial_revisions r
        ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id AND r.site_id=e.site_id
        WHERE e.site_id=${owner.site_id} AND e.collection=${collection} AND e.document_id=${documentId} AND e.pathname=${link.pathname}
        ORDER BY e.id DESC LIMIT 1`)).rows[0]
      if (!event) { links.delete(key); continue }
      const version = await payload.findVersions({ collection, req, overrideAccess: true, where: { id: { equals: event.version_id }, parent: { equals: documentId } }, limit: 1, depth: 0 })
      const targetSnapshot = version.docs[0]?.version
      const title = Reflect.get(targetSnapshot ?? {}, 'title')
      const targetFields = contentFields(collection).map(field => 'name' in field ? field.name : '')
      if (!targetSnapshot || fingerprint(targetSnapshot, targetFields, owner.site_id) !== event.content_hash ||
        Reflect.get(targetSnapshot, 'pathname') !== link.pathname || typeof title !== 'string') { links.delete(key); continue }
      link.title = title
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
    const pathParts = pathname.split('/').filter(Boolean)
    const breadcrumbPaths = ['/', ...pathParts.map((_, at) => '/' + pathParts.slice(0, at + 1).join('/') + '/')]
    const breadcrumbs = breadcrumbPaths.flatMap(path => [...links.values()].find(link => link.pathname === path) ? [{ pathname: path, title: [...links.values()].find(link => link.pathname === path)!.title }] : [])
    const seo = record(data.seo) ? data.seo : {}
    const details: Record<string, unknown> = {}
    if (owner.collection === 'tours') Object.assign(details, { durationDays: data.durationDays, difficulty: data.difficulty,
      itinerary: array(data.itinerary).map(row => ({ stage: row.stage, title: row.title, description: rich(row.description) })),
      inclusions: array(data.inclusions).map(row => row.item), exclusions: array(data.exclusions).map(row => row.item),
      faq: array(data.faq).map(row => ({ question: row.question, answer: row.answer })) })
    if (owner.collection === 'destinations') Object.assign(details, { geographicDescription: data.geographicDescription, parent: resolve(data.parent, 'destinations') })
    if (owner.collection === 'experiences') details.activityIdentity = data.activityIdentity
    if (owner.collection === 'articles') Object.assign(details, { primaryTopic: data.primaryTopic, searchIntent: data.searchIntent, authorName: data.authorName,
      editorialKind: data.editorialKind, sources: array(data.sources).map(row => ({ label: row.label, url: row.url, consultedAt: row.consultedAt })),
      reviewedAt: data.reviewedAt, contentUpdatedAt: data.contentUpdatedAt })
    if (owner.collection === 'pages') Object.assign(details, { pageKind: data.pageKind,
      sections: array(data.sections).flatMap((row): Record<string, unknown>[] => row.blockType === 'prose' ? [{ type: 'prose', heading: row.heading, body: rich(row.body) }] : row.blockType === 'selection' ? [{ type: 'selection', heading: row.heading, items: (Array.isArray(row.items) ? row.items : []).flatMap((item: unknown) => resolve(item) ? [resolve(item)!] : []) }] : []) })
    const result = { schemaVersion: 1, siteId, pathname, collection: owner.collection,
      title: String(data.title), summary: String(data.summary), body: rich(data.body),
      seo: { title: String(seo.title), description: String(seo.description), indexIntent: seo.indexIntent === 'index' ? 'index' : 'noindex',
        ...(typeof seo.openGraphTitle === 'string' ? { openGraphTitle: seo.openGraphTitle } : {}),
        ...(typeof seo.openGraphDescription === 'string' ? { openGraphDescription: seo.openGraphDescription } : {}) },
      breadcrumbs, contextualLinks, related, highlights, details } as PublicContentV1
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}
