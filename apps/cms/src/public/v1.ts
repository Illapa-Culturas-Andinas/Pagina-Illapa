import { snapshotVersions, snapshotMedia } from './read-cache'
import { sql } from '@payloadcms/db-postgres'
import { publicSnapshot, type PublicContext } from './snapshot'
import type { CollectionSlug, Payload } from 'payload'
import { getPublicProjection, isV1Page, record, id, requiredString, optionalString, array, contentMedia, isImageUsage, type PublicExtensionProjection, type RouteImageUse } from './projections'
import { verifiesFingerprint } from '../editorial/fingerprint'
import { validateLexical } from '../editorial/lexical'
import { PublicReadError } from './query'
import { imageGeneration } from './image-generation'
import { availableMedia, previewImage, publicImage, type MediaRow } from './media'
import { compatKey, formerIdentities, type FormerIdentity } from './legacy-compat'
import { legacyView } from '../migration/legacy/map'
import { validateContent } from '../editorial/content'
import { resolvePageProfile } from '../profiles/resolve'
import { isPublicContentV1, relatedLinks, type PublicContentV1, publicCollections, type PublicCollection, type PublicImage, type PublicLink, type RichNode } from './contract'
export { PublicReadError, parsePublicQuery } from './query'
export type { PublicContentV1, PublicLink, RichNode } from './contract'

export function publicationFields(payload: Payload, collection: CollectionSlug): readonly string[] {
  const editorial = payload.collections[collection]?.config.custom?.illapaEditorial
  if (editorial?.routable !== true || !Array.isArray(editorial.contentFields) ||
    !editorial.contentFields.length || !editorial.contentFields.every((field: unknown) => typeof field === 'string')) {
    throw new PublicReadError(503)
  }
  return editorial.contentFields
}

/** One MVCC generation covers route ownership, exact native version and links. */
export async function readPublicContent(payload: Payload, siteId: string, pathname: string, context?: PublicContext): Promise<PublicContentV1> {
  return publicSnapshot(payload, ctx => projectRoute(ctx, siteId, pathname), context) as Promise<PublicContentV1>
}

export function readConfiguredPublicContent(payload: Payload, siteId: string, pathname: string) {
  return publicSnapshot(payload, ctx => projectRoute(ctx, siteId, pathname, true))
}

type MediaRequirement = { ids: string[]; imageIds: string[] }

export function requiredMedia(data: Record<string, unknown>, sections: ReturnType<NonNullable<PublicExtensionProjection['sections']>>): MediaRequirement {
  const mediaRows = Array.isArray(data.mediaReferences) ? data.mediaReferences : []
  if (mediaRows.length > 100) throw new PublicReadError(503)
  const blockImages = sections.flatMap(({ block, row }) => block.imageIds?.(row) ?? [])
  const referenceIds = mediaRows.map(row => record(row) ? id(row.asset) : null)
  const referenceImages = mediaRows.flatMap(row => record(row) && isImageUsage(row.usage) ? [id(row.asset)] : [])
  if ([...blockImages, ...referenceIds].some(value => value === null)) throw new PublicReadError(503)
  return { ids: [...new Set([...blockImages, ...referenceIds] as string[])], imageIds: [...blockImages, ...referenceImages] as string[] }
}

export function hasRequiredMedia(requirement: MediaRequirement, media: ReadonlyMap<string, MediaRow>) {
  return requirement.ids.every(value => media.has(value)) &&
    requirement.imageIds.every(value => media.get(value)?.kind === 'image')
}

type RouteRow = { collection: string; document_id: string; pathname: string; version_id: string; content_hash: string; fingerprint_algorithm: string }

type Sections = ReturnType<NonNullable<PublicExtensionProjection['sections']>>
/** ADR-007 §2.8: public contract v2 replaces only the projection of unified pages. */
export type V2Variant = {
  prepare?: (ctx: PublicContext, site: number, data: Record<string, unknown>) => Promise<void>
  sections: (data: Record<string, unknown>) => Sections
  build: (data: Record<string, unknown>, input: { siteId: string; pathname: string; breadcrumbs: { pathname: string; title: string }[]; sections: Sections
    context: { rich: (value: unknown) => RichNode; resolve: (value: unknown, fallback?: PublicCollection) => PublicLink | null; image: (use: RouteImageUse, mediaId: string | null, alt?: unknown) => PublicImage } }) => unknown
}

type Owner = { site_id: number; collection: string; document_id: string; version_id: string; content_hash: string; fingerprint_algorithm: string }

/** HU-04 · Owner of a draft preview: the latest saved version of one page of a
 * site that is not archived, published or not. Only `public/preview.ts` passes
 * it; every public route resolves its owner from the published route claim. */
export type PreviewOwner = { documentId: string }

export async function projectRoute(ctx: PublicContext, siteId: string, requested: string, extensions = false, v2?: V2Variant, draft?: PreviewOwner) {
  const { payload, db, checkBudget, images } = ctx
  // A preview is only ever projected by a context prepared for it, and vice versa.
  if (!!draft !== !!ctx.preview || (draft && !v2)) throw new PublicReadError(503)
  let pathname = requested
  await checkBudget()
  const owner = draft ? (await db.execute<Owner>(sql`
    SELECT s.id AS site_id, e.collection, e.document_id, e.version_id, r.content_hash, r.fingerprint_algorithm
    FROM sites s JOIN editorial_resources e ON e.site_id=s.id AND e.collection='pages' AND e.document_id=${draft.documentId}
    JOIN editorial_revisions r ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id AND r.site_id=s.id
    WHERE s.site_id=${siteId} AND s.status<>'archived'
    FOR SHARE OF s`)).rows[0] : (await db.execute<Owner>(sql`
    SELECT s.id AS site_id, c.collection, c.document_id, e.version_id, r.content_hash, r.fingerprint_algorithm
    FROM sites s JOIN route_claims c ON c.site_id=s.id
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=s.id
    WHERE s.site_id=${siteId} AND s.status='active' AND c.pathname=${pathname} AND c.state='published'
    FOR SHARE OF s, c`)).rows[0]
  if (!owner) throw new PublicReadError(404)
  // ADR-007 §2.8: v1 projects a page that replaces a former document as that document.
  const ownerFormer = !v2 && owner.collection === 'pages' ? (await formerIdentities(ctx, [owner.document_id])).get(owner.document_id) : undefined
  const projection = getPublicProjection(ownerFormer?.collection ?? owner.collection)
  // v2 serves unified pages only; legacy collections stay on v1.
  if (v2 && owner.collection !== 'pages') throw new PublicReadError(404)
  const collection = owner.collection as CollectionSlug
  const config = Object.hasOwn(payload.collections, collection) ? payload.collections[collection].config.custom : undefined
  const extension: PublicExtensionProjection | undefined = extensions && !projection &&
    config?.illapaEditorial?.routable === true ? config.illapaPublicExtension : undefined
  if (!projection && !extension) throw new PublicReadError(404)
  const fields = publicationFields(payload, collection)
  const versions = await snapshotVersions(ctx, collection, [owner.version_id])
  const snapshot = versions.docs[0]?.version
  if (!snapshot || String(versions.docs[0]?.parent) !== owner.document_id || id(Reflect.get(snapshot, 'site')) !== String(owner.site_id) ||
    !verifiesFingerprint(snapshot, fields, owner.site_id, owner)) throw new PublicReadError(503)
  // A draft has no route claim to answer for: its route is the one it saved.
  if (draft) {
    const saved = Reflect.get(snapshot, 'pathname')
    if (typeof saved !== 'string' || !saved.startsWith('/') || !saved.endsWith('/') || saved.length > 240) throw new PublicReadError(503)
    pathname = saved
  }
  if (Reflect.get(snapshot, 'pathname') !== pathname) throw new PublicReadError(503)
  const data = snapshot as unknown as Record<string, unknown>
  await v2?.prepare?.(ctx, Number(owner.site_id), data)
  const sections = v2 ? v2.sections(data) : (projection ?? extension)?.sections?.(data) ?? []
  // Derive page references from the verified revision and effective composition.
  // Historical ledgers omitted retired slots on re-publication; restoring them
  // must recover their links without rewriting the approved revision or ledger.
  let pageReferences: { collection: string; id: string }[] | null = null
  if (collection === 'pages') {
    try {
      const schema = payload.collections.pages.config.fields.filter(field => 'name' in field && fields.includes(field.name))
      const profile = await resolvePageProfile(db, owner.site_id, data, 'public')
      const effective = new Set(sections.map(section => Array.isArray(data.sections) ? data.sections.indexOf(section.row) : -1))
      pageReferences = validateContent(schema, Object.fromEntries(fields.map(field => [field, data[field]])), false, effective, undefined, profile)
        .filter(ref => ref.collection !== 'media' && ref.collection !== 'templates' && !ref.retained)
      if (pageReferences.length > 178) throw new PublicReadError(503)
    } catch { throw new PublicReadError(503) }
  }
  const referenceSource = pageReferences === null ? sql`SELECT target_collection, target_id FROM content_links
    WHERE collection=${owner.collection} AND document_id=${owner.document_id} AND slot='published'`
    : pageReferences.length ? sql`SELECT column1::text AS target_collection, column2::text AS target_id FROM
      (VALUES ${sql.join(pageReferences.map(ref => sql`(${ref.collection}, ${ref.id})`), sql`,`)}) refs`
      : sql`SELECT NULL::text AS target_collection, NULL::text AS target_id WHERE false`
  const ownerMedia = requiredMedia(data, sections)
  // Only the previewed page itself may use media that is not published yet;
  // the pages it links are still judged as the public would see them.
  const media = ctx.preview ? await availableMedia(db, owner.site_id, ownerMedia.ids, false, false)
    : await snapshotMedia(ctx, owner.site_id, ownerMedia.ids)
  if (!hasRequiredMedia(ownerMedia, media)) throw new PublicReadError(404)
  if (ctx.preview) ctx.preview.unpublishedMedia = [...media.values()].filter(row => row.state !== 'published').length
  const links = new Map<string, PublicLink>()
  // Claims this route names, plus every claim whose pathname is a prefix of it
  // (root and self included). route_claims_pathname_check admits neither LIKE
  // wildcards nor non-ASCII, so `pathname LIKE c.pathname || '%'` equals
  // `c.pathname IN (prefixes)`. Both branches use indexes; the per-claim
  // event and revision lookups then run only for those candidates.
  const prefixes = [...new Set(Array.from({ length: Math.min(pathname.length, 240) }, (_, at) => pathname.slice(0, at + 1))
    .filter(prefix => /^[\x21-\x7e]+$/.test(prefix)))]
  const rows = await db.execute<RouteRow>(sql`WITH snapshot_refs AS (${referenceSource})
    SELECT c.collection,c.document_id,c.pathname,e.version_id,r.content_hash,r.fingerprint_algorithm
    FROM (SELECT site_id,collection,document_id,pathname FROM route_claims
        WHERE site_id=${owner.site_id} AND state='published' AND pathname IN (${sql.join(prefixes.map(prefix => sql`${prefix}`), sql`,`)})
      UNION
      SELECT c.site_id,c.collection,c.document_id,c.pathname FROM snapshot_refs l
        JOIN route_claims c ON c.collection=l.target_collection AND c.document_id=l.target_id
        WHERE c.site_id=${owner.site_id} AND c.state='published'
      UNION
      -- Existing snapshots retain their references: both contracts follow the
      -- verified same-site map to the replacement page without rewriting them.
      SELECT c.site_id,c.collection,c.document_id,c.pathname FROM snapshot_refs l
        JOIN legacy_content_map m ON m.legacy_collection=l.target_collection AND m.legacy_id=l.target_id AND m.state='transferred'
        JOIN route_claims c ON c.collection='pages' AND c.document_id=m.page_id AND c.site_id=m.site_id
        WHERE c.site_id=${owner.site_id} AND c.state='published'
        ) c
    JOIN sites s ON s.id=c.site_id
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
      AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
      AND r.version_id=e.version_id AND r.site_id=c.site_id
    WHERE s.status='active'
    LIMIT 201`)
  if (rows.rows.length > 200) throw new PublicReadError(503)
  // Former identities of every page this projection may link (v1 only).
  const formers: Map<string, FormerIdentity> = v2 ? new Map() : await formerIdentities(ctx,
    [owner.document_id, ...rows.rows.filter(row => row.collection === 'pages').map(row => row.document_id)])
  const keyOf = (type: string, target: string) => compatKey(formers, type, target)
  const aliases = v2 ? new Map((await db.execute<{ legacy_collection: string; legacy_id: string; page_id: string }>(sql`
    SELECT legacy_collection, legacy_id, page_id FROM legacy_content_map WHERE site_id = ${owner.site_id} AND state = 'transferred'
      AND page_id IN (${sql.join(rows.rows.filter(row => row.collection === 'pages').map(row => sql`${row.document_id}`).concat(sql`NULL`), sql`,`)})`
  )).rows.map(row => [`${row.legacy_collection}:${row.legacy_id}`, row.page_id])) : new Map<string, string>()
  // A migrated destination keeps its parent as a page reference in its profile data.
  const parentPath = ownerFormer ? 'profileData.parent' : 'parent'
  const parentOf = (snapshot: object) => ownerFormer ? id(Reflect.get(Reflect.get(snapshot, 'profileData') ?? {}, 'parent')) : id(Reflect.get(snapshot, 'parent'))
  // Descendants have their own bound so a large hub stays readable.
  let childRows: RouteRow[] = []
  if (projection?.parentBreadcrumbs) {
    await checkBudget()
    childRows = (await db.execute<RouteRow>(sql`
      SELECT c.collection,c.document_id,c.pathname,e.version_id,r.content_hash,r.fingerprint_algorithm
      FROM content_links l JOIN route_claims c ON c.collection=l.collection AND c.document_id=l.document_id AND c.state='published'
      JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
        AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
        AND r.version_id=e.version_id AND r.site_id=c.site_id
      WHERE c.site_id=${owner.site_id} AND l.collection=${owner.collection} AND l.target_collection=${owner.collection}
        AND l.target_id=${owner.document_id} AND l.slot='published' AND l.field_path=${parentPath}
      ORDER BY c.pathname COLLATE "C" LIMIT ${relatedLinks + 1}`)).rows
  }
  const childrenTruncated = childRows.length > relatedLinks
  childRows = childRows.slice(0, relatedLinks)
  const byCollection = new Map<PublicCollection, RouteRow[]>()
  if (childRows.length && !v2) for (const [key, value] of await formerIdentities(ctx, childRows.filter(row => row.collection === 'pages').map(row => row.document_id))) formers.set(key, value)
  for (const row of new Map([...rows.rows, ...childRows].map(row => [`${row.collection}:${row.document_id}`, row])).values()) {
    const target = getPublicProjection(row.collection)
    if (!target) continue
    const group = byCollection.get(target.collection) ?? []
    group.push(row)
    byCollection.set(target.collection, group)
  }
  // Payload returns exact native versions in one bounded query per collection.
  const candidates: { collection: PublicCollection; row: RouteRow; title: string; media: MediaRequirement }[] = []
  for (const [collection, targets] of byCollection) {
    const targetFields = publicationFields(payload, collection)
    const versions = await snapshotVersions(ctx, collection, targets.map(row => row.version_id))
    const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
    for (const row of targets) {
      const version = byVersion.get(row.version_id)
      const targetSnapshot = version?.version
      const title = Reflect.get(targetSnapshot ?? {}, 'title')
      if (!targetSnapshot || String(version?.parent) !== row.document_id ||
        !verifiesFingerprint(targetSnapshot, targetFields, owner.site_id, row) ||
        Reflect.get(targetSnapshot, 'pathname') !== row.pathname || typeof title !== 'string') {
        payload.logger.warn({ msg: 'Published relation snapshot rejected', siteId,
          collection: row.collection, documentId: row.document_id })
        continue
      }
      // ADR-007: v1 never links a unified page it cannot serve itself (pages that
      // replace former documents are served as those documents).
      if (!v2 && collection === 'pages' && !formers.has(row.document_id) && !isV1Page(targetSnapshot as unknown as Record<string, unknown>)) continue
      const targetProjection = getPublicProjection(collection)!
      try {
        const targetData = targetSnapshot as unknown as Record<string, unknown>
        const targetSections = v2 && collection === 'pages' ? v2.sections : targetProjection.sections
        candidates.push({ collection, row, title, media: requiredMedia(targetData,
          targetSections?.(targetData) ?? []) })
      } catch (error) {
        if (!(error instanceof PublicReadError)) throw error
        payload.logger.warn({ msg: 'Published relation media requirements rejected', siteId,
          collection: row.collection, documentId: row.document_id })
      }
    }
  }
  const targetMedia = await snapshotMedia(ctx, owner.site_id, [...new Set(candidates.flatMap(candidate => candidate.media.ids))])
  for (const candidate of candidates) {
    if (hasRequiredMedia(candidate.media, targetMedia)) {
      const { collection, row, title } = candidate
      const former = collection === 'pages' ? formers.get(row.document_id) : undefined
      links.set(keyOf(collection, row.document_id), { collection: former?.collection ?? collection, pathname: row.pathname, title })
    }
  }
  const resolve = (value: unknown, fallback?: PublicCollection): PublicLink | null => {
    const relation = record(value) && 'relationTo' in value ? value : null
    const collection = relation?.relationTo ?? fallback, target = id(relation?.value ?? value)
    if (v2 && collection !== 'pages') {
      const page = target ? aliases.get(`${collection}:${target}`) : null
      return page ? links.get(`pages:${page}`) ?? null : null
    }
    return getPublicProjection(collection) && target ? links.get(keyOf(String(collection), target)) ?? null : null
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
  // A migrated page keeps the image URLs of the legacy snapshot it reproduces
  // until it is republished (opaque generation of the same public content).
  const generation = ownerFormer && ownerFormer.pageVersion === owner.version_id && ownerFormer.legacyVersion && ownerFormer.legacyHash
    ? imageGeneration(siteId, pathname, ownerFormer.legacyVersion, ownerFormer.legacyHash)
    : imageGeneration(siteId, pathname, owner.version_id, owner.content_hash)
  // `media` holds only what this approved snapshot references on its own site.
  const preview = ctx.preview
  const image = (use: RouteImageUse, mediaId: string | null, alt?: unknown) => preview
    ? previewImage({ media, mediaId, alt, sign: preview.sign })
    : publicImage({ images, siteId, target: { pathname, ...use }, generation, media, mediaId, alt })
  const children = { links: childRows.flatMap(row => links.get(keyOf(row.collection, row.document_id)) ?? []), truncated: childrenTruncated }
  if (v2) {
    const parts = pathname.split('/').filter(Boolean)
    const breadcrumbs = ['/', ...parts.map((_, at) => '/' + parts.slice(0, at + 1).join('/') + '/')].flatMap(path => {
      // v2 serves unified pages only: legacy owners of a prefix are not linked.
      const target = [...links.values()].find(item => item.pathname === path && item.collection === 'pages')
      return target ? [{ pathname: path, title: target.title }] : []
    })
    return v2.build(data, { siteId, pathname, breadcrumbs, sections, context: { rich, resolve, image } })
  }
  if (extension) {
    const result = await extension.project(data, { db, site: owner.site_id, siteId, pathname, rich, resolve, media, sections, parentLink: null, children, image })
    if (!extension.validate(result)) throw new PublicReadError(503)
    return result
  }
  if (!projection) throw new PublicReadError(503)
  const publicCollection = projection.collection
  const view = ownerFormer ? legacyView(ownerFormer.collection, data, page => {
    const former = formers.get(page)
    return former ? { collection: former.collection, id: former.id } : null
  }) : data
  const contextualLinks = array(view.contextualLinks).flatMap(row => { const target = resolve(row.target); return target && typeof row.label === 'string' ? [{ label: row.label, target }] : [] })
  const related: PublicContentV1['related'] = {}
  for (const type of publicCollections) if (type !== publicCollection) related[type] = (Array.isArray(view[type]) ? view[type] : []).flatMap((value: unknown) => resolve(value, type) ? [resolve(value, type)!] : [])
  const highlights = array(view.highlights).flatMap(row => { const target = resolve(row.target); return target ? [{ target, ...(typeof row.caption === 'string' ? { caption: row.caption } : {}) }] : [] })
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
    let parent = parentOf(data)
    for (let depth = 0; parent; depth++) {
      if (depth >= 20 || seen.has(parent)) throw new PublicReadError(503)
      seen.add(parent)
      const claim = (await db.execute<{ pathname: string }>(sql`
        SELECT pathname FROM route_claims WHERE site_id=${owner.site_id} AND collection=${collection}
        AND document_id=${parent} AND state='published'`)).rows[0]
      if (!claim) break
      const event = (await db.execute<{ version_id: string; content_hash: string; fingerprint_algorithm: string }>(sql`
        SELECT e.version_id,r.content_hash,r.fingerprint_algorithm FROM route_events e JOIN editorial_revisions r
        ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id AND r.site_id=e.site_id
        WHERE e.site_id=${owner.site_id} AND e.collection=${collection} AND e.document_id=${parent} AND e.pathname=${claim.pathname}
        ORDER BY e.id DESC LIMIT 1`)).rows[0]
      if (!event) throw new PublicReadError(503)
      const version = await snapshotVersions(ctx, collection, [event.version_id])
      const ancestor = version.docs[0]?.version
      if (ownerFormer && (Reflect.get(ancestor ?? {}, 'pageKind') !== 'destination' ||
        (await formerIdentities(ctx, [parent])).get(parent)?.collection !== 'destinations')) break
      if (!ancestor || String(version.docs[0]?.parent) !== parent || !verifiesFingerprint(ancestor, fields, owner.site_id, event) ||
        Reflect.get(ancestor, 'pathname') !== claim.pathname || typeof Reflect.get(ancestor, 'title') !== 'string') throw new PublicReadError(503)
      const link: PublicLink = { collection: publicCollection, pathname: claim.pathname, title: Reflect.get(ancestor, 'title') as string }
      const ancestorData = ancestor as unknown as Record<string, unknown>
      const requirement = requiredMedia(ancestorData, projection.sections?.(ancestorData) ?? [])
      const ancestorMedia = await snapshotMedia(ctx, owner.site_id, requirement.ids)
      if (hasRequiredMedia(requirement, ancestorMedia)) {
        if (depth === 0) parentLink = link
        ancestors.unshift(link)
      }
      parent = parentOf(ancestor)
    }
    const self = { pathname, title: requiredString(data.title) }
    breadcrumbs = [...(root ? [{ pathname: root.pathname, title: root.title }] : []),
      ...ancestors.map(({ pathname: path, title }) => ({ pathname: path, title })), self]
      .filter((item, index, all) => all.findIndex(other => other.pathname === item.pathname) === index)
  }
  const seo = record(data.seo) ? data.seo : {}
  const context = { rich, resolve, media, parentLink, children, sections, image }
  const details = projection.project(view, context)
  const result = { schemaVersion: 1, siteId, pathname, collection: publicCollection, media: contentMedia(data, context),
    title: requiredString(data.title), summary: requiredString(data.summary), body: rich(data.body),
    seo: { title: requiredString(seo.title), description: requiredString(seo.description), indexIntent: seo.indexIntent,
      ...(optionalString(seo.openGraphTitle) !== undefined ? { openGraphTitle: optionalString(seo.openGraphTitle) } : {}),
      ...(optionalString(seo.openGraphDescription) !== undefined ? { openGraphDescription: optionalString(seo.openGraphDescription) } : {}) },
    breadcrumbs, contextualLinks, related, highlights, details }
  if (!isPublicContentV1(result)) throw new PublicReadError(503)
  return result
}
