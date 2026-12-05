import { sql } from '@payloadcms/db-postgres'
import { createHash } from 'node:crypto'
import { APIError, createLocalReq, type CollectionSlug, type PayloadRequest, type RequiredDataFromCollectionSlug, type DataFromCollectionSlug } from 'payload'
import { currentActor, lockAuthority, preauthenticate, requireRole } from './authority'
import { authorizeReferences, draftInput, saveReferences, validateContent } from './content'
import { assertHomeRoute, normalizePathname } from '../routing/pathname'
import { publishRoute, reserveRoute } from '../routing/registry'
import { isTaxonomy } from '../collections/content/fields'
import { claimTermSlug, normalizeTermSlug, protectTermParent, requireSnapshotSlug, taxonomyMetadata } from './taxonomy'
import { selectedPolicy, checkPolicy } from './policy'
import { attest } from '../operations/attestation'
import { assertCategoryDepth, assertCategoryRoutesStable, assertPageRoute, derivePageRoute, derivesRoute } from './pageRoutes'
import { validateComponents } from './components'

const writes = new WeakSet<PayloadRequest>()
export const isEditorialWrite = (req: PayloadRequest) => writes.has(req)
type State = 'draft' | 'in-review' | 'approved' | 'published' | 'rejected'
type Resource = { document_id: string; site_id: number; version_id: string; author_id: number; state: State }

function invalid(message: string): never { throw new APIError(message, 409) }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new APIError('Object required', 400)
  return value as Record<string, unknown>
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]))
  return value
}
export function fingerprint(version: object, fields: readonly string[], site: number, taxonomy = false) {
  // Historical snapshots predate taxonomy assignments. Payload materializes absent hasMany values as [].
  // Settings snapshots approved before branding and submenus carry neither value.
  const settings = fields.includes('mainNavigation') && fields.includes('footerNavigation')
  const digestFields = fields.filter(key => !(['categories', 'tags'].includes(key) && Array.isArray(Reflect.get(version, key)) && !Reflect.get(version, key).length) &&
    !(taxonomy && taxonomyMetadata.includes(key) && Reflect.get(version, key) == null) &&
    !(settings && key === 'logo' && Reflect.get(version, key) == null))
  const value = (key: string) => settings && (key === 'mainNavigation' || key === 'footerNavigation')
    ? withoutEmptySubItems(Reflect.get(version, key)) : Reflect.get(version, key)
  return createHash('sha256').update(JSON.stringify(canonical({ site, content: Object.fromEntries(digestFields.map(key => [key, value(key)])) }))).digest('hex')
}

function withoutEmptySubItems(rows: unknown) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => {
    if (!row || typeof row !== 'object') return row
    const { subItems, ...rest } = row as Record<string, unknown>
    return subItems == null || Array.isArray(subItems) && !subItems.length ? rest : row
  })
}

/** The sole write entry point, for authenticated REST and trusted server callers.
 * Owns a fresh transaction. The caller must not compose it into another transaction.
 * The collection/field registry is resolved from server configuration, never HTTP input.
 */
export async function editorialCommand(incoming: PayloadRequest, slug: string, fields: readonly string[], input: unknown) {
  await preauthenticate(incoming)
  if (incoming.transactionID) throw new APIError('Editorial command owns its transaction', 400)
  const command = object(input)
  if (JSON.stringify(command).length > 1000000) throw new APIError('El contenido supera el límite de 1 MB por comando', 413)
  const action = command.action
  if (typeof action !== 'string' || !['create', 'edit', 'submit', 'approve', 'reject', 'return', 'publish'].includes(action)) {
    throw new APIError('Unknown editorial action', 400)
  }
  const allowed = ['action', 'id', 'expectedVersion', ...(action === 'create' ? ['siteId', 'content'] : action === 'edit' ? ['content'] : [])]
  if (Object.keys(command).some(key => !allowed.includes(key))) throw new APIError('Unknown command field', 400)
  const collection = slug as CollectionSlug
  const config = incoming.payload.collections[collection]?.config
  if (!config?.endpoints || !config.endpoints.some(endpoint => endpoint.path === '/editorial')) throw new APIError('Editorial collection required', 400)
  // Verify caller-provided server arguments against the actual configured fields.
  const configured = config.fields.filter(field => 'name' in field && !['site', '_status', 'id', 'createdAt', 'updatedAt'].includes(field.name)).map(field => 'name' in field ? field.name : '')
  if (JSON.stringify(fields) !== JSON.stringify(configured)) throw new APIError('Editorial field contract mismatch', 400)
  const payload = incoming.payload
  // Collection custom metadata is server-owned; callers cannot alter route policy.
  const routable = config.custom?.illapaEditorial?.routable === true
  const taxonomy = isTaxonomy(slug)
  const publishedOnly = config.custom?.illapaEditorial?.publishedReferencesOnly === true
  const publishedOnPublish = config.custom?.illapaEditorial?.publishedReferencesOnPublish === true
  const schema = config.fields.filter(field => 'name' in field && fields.includes(field.name))
  const req = await createLocalReq({ user: incoming.user ?? undefined }, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (transactionID == null) throw new APIError('Transactions required', 503)
  req.transactionID = transactionID
  try {
    const db = await lockAuthority(req)
    await currentActor(req)
    let resource: Resource | undefined
    if (action !== 'create') {
      if (typeof command.id !== 'string' || typeof command.expectedVersion !== 'string') throw new APIError('Document and expected version required', 400)
      const result = await db.execute<Resource>(sql`SELECT * FROM editorial_resources WHERE collection = ${slug} AND document_id = ${command.id} FOR UPDATE`)
      resource = result.rows[0]
      if (!resource) throw new APIError('Editorial resource unavailable', 403)
    }
    let site = resource?.site_id
    if (action === 'create') {
      if (typeof command.siteId !== 'string') throw new APIError('siteId required', 400)
      const result = await db.execute<{ id: number }>(sql`SELECT id FROM sites WHERE site_id = ${command.siteId}`)
      site = result.rows[0]?.id
      if (!site) throw new APIError('Editorial resource unavailable', 403)
    }
    if (!site) throw new APIError('Editorial resource unavailable', 403)
    const role = action === 'approve' || action === 'reject' ? 'reviewer' : action === 'publish' ? 'publisher' : 'editor'
    const actor = await requireRole(req, site, role)
    // Hold a shared row lock through commit. Concurrent status changes either
    // finish first and are observed here, or wait for this editorial operation.
    const lifecycle = await db.execute<{ status: 'draft' | 'active' | 'archived' }>(sql`SELECT status FROM sites WHERE id = ${site} FOR SHARE`)
    const status = lifecycle.rows[0]?.status
    if (!status) throw new APIError('Editorial resource unavailable', 403)
    if (status === 'archived' || action === 'publish' && status !== 'active') {
      throw new APIError('Site lifecycle does not allow this editorial action', 409)
    }
    if (resource && resource.version_id !== command.expectedVersion) invalid('Stale version')
    // Native IDs are server-generated; a digest additionally detects an in-place
    // change to their content through future adapter/version behavior.
    let reviewedSnapshot: object | undefined
    if (resource && ['approve', 'reject', 'publish'].includes(String(action))) {
      const latest = await payload.findVersions({ collection, req, overrideAccess: true, where: { parent: { equals: resource.document_id } }, sort: '-id', limit: 1, depth: 0 })
      const evidence = await db.execute<{ content_hash: string }>(sql`SELECT content_hash FROM editorial_revisions
        WHERE collection = ${slug} AND document_id = ${resource.document_id} AND version_id = ${resource.version_id}`)
      if (String(latest.docs[0]?.id) !== resource.version_id || !latest.docs[0] ||
        fingerprint(latest.docs[0].version, fields, site, taxonomy) !== evidence.rows[0]?.content_hash) invalid('Native revision changed')
      reviewedSnapshot = latest.docs[0].version
    }
    let submittedPolicy: number | null = null
    let next: State = 'draft'
    let version = resource?.version_id ?? ''
    let id = resource?.document_id ?? ''
    let slugChange: { from: string | null; to: string } | undefined
    if (action === 'create' || action === 'edit') {
      const content = draftInput(schema, object(command.content))
      if (!Object.keys(content).length || Object.keys(content).some(key => !fields.includes(key))) throw new APIError('Invalid content fields', 400)
      if (routable && content.pathname != null) {
        try { content.pathname = normalizePathname(content.pathname) } catch (error) { throw new APIError((error as Error).message, 400) }
      }
      const previous = action === 'edit' ? await payload.findByID({ collection, id, req, overrideAccess: true, draft: true, depth: 0 }) : {}
      if (taxonomy) {
        const oldSlug = Reflect.get(previous, 'slug') as string | null | undefined
        const termSlug = normalizeTermSlug(content.slug ?? oldSlug ?? content.title ?? Reflect.get(previous, 'title'))
        content.slug = termSlug
        content.sortOrder = content.sortOrder ?? Reflect.get(previous, 'sortOrder') ?? 0
        content.indexIntent = content.indexIntent ?? Reflect.get(previous, 'indexIntent') ?? 'noindex'
        if (termSlug !== oldSlug) slugChange = { from: oldSlug ?? null, to: termSlug }
      }
      if (slug === 'tours' && Reflect.get(previous, 'productIdentity') && content.productIdentity !== undefined && content.productIdentity !== Reflect.get(previous, 'productIdentity')) invalid('La identidad del producto es estable; cree otro producto si corresponde')
      const merged = { ...Object.fromEntries(fields.map(key => [key, Reflect.get(previous, key)])), ...content }
      // ADR-007: unified pages (slug or primary category, or created without a
      // typed route) get a server-derived route. Legacy pages without
      // slug or category keep their reviewed pathname until an editor opts in.
      if (slug === 'pages') {
        if (derivesRoute(merged) || derivesRoute(previous) || action === 'create' && (merged.pathname == null || merged.pathname === '')) {
          const pathname = await derivePageRoute(db, site, merged, 'draft')
          content.pathname = merged.pathname = pathname
          if (merged.slug !== undefined) content.slug = merged.slug
        }
        validateComponents(merged.sections, false)
      }
      if (slug === 'categories') {
        await assertCategoryDepth(db, site, merged.parent)
        if (id) await assertCategoryRoutesStable(db, site, id, { slug: merged.slug, parent: merged.parent })
      }
      if (routable) { try { assertHomeRoute(slug, merged) } catch (error) { throw new APIError((error as Error).message, 400) } }
      const refs = validateContent(schema, merged, false)
      await authorizeReferences(req, refs, site, slug, id, publishedOnly)
      if (taxonomy && id) await protectTermParent(db, slug, id, merged.parent, 'draft')
      writes.add(req)
      const data = { ...content, site, _status: 'draft' as const }
      const doc = action === 'create'
        ? await payload.create({ collection, data: data as unknown as RequiredDataFromCollectionSlug<CollectionSlug>, req, overrideAccess: false, draft: true, depth: 0 })
        : await payload.update({ collection, id, data: data as Partial<DataFromCollectionSlug<CollectionSlug>>, req, overrideAccess: false, draft: true, depth: 0 })
      writes.delete(req)
      id = String(doc.id)
      const versions = await payload.findVersions({ collection, req, overrideAccess: true, where: { parent: { equals: doc.id } }, sort: '-id', limit: 1, depth: 0 })
      if (!versions.docs[0]) throw new APIError('Native version missing', 500)
      version = String(versions.docs[0].id)
      const saved = Object.fromEntries(fields.map(key => [key, Reflect.get(versions.docs[0].version, key)]))
      const savedRefs = validateContent(schema, saved, false)
      await authorizeReferences(req, savedRefs, site, slug, id, publishedOnly)
      const hash = fingerprint(versions.docs[0].version, fields, site, taxonomy)
      await attest(db, 'editorial_revisions', { collection: slug, document_id: id, version_id: version, author_id: actor, site_id: site, content_hash: hash })
      await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
        VALUES (${slug}, ${id}, ${version}, ${actor}, ${site}, ${hash})`)
      await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
        VALUES (${slug}, ${id}, ${site}, ${version}, ${actor}, 'draft')
        ON CONFLICT (collection, document_id) DO UPDATE SET version_id = EXCLUDED.version_id, author_id = EXCLUDED.author_id, state = 'draft'`)
      if (taxonomy) await claimTermSlug(db, slug, site, id, requireSnapshotSlug(saved.slug), false)
      if (routable) {
        if (saved.pathname) await reserveRoute(req, site, slug, id, saved.pathname)
        else await db.execute(sql`DELETE FROM route_claims WHERE site_id = ${site} AND collection = ${slug} AND document_id = ${id} AND state = 'reserved'`)
      }
      await saveReferences(req, savedRefs, slug, id, 'draft')
    } else {
      if (!resource) throw new APIError('Resource required', 404)
      const state = resource.state
      if (action === 'submit') {
        if (!['draft', 'rejected'].includes(state)) invalid('Draft or rejected version required')
        const draft = await payload.findByID({ collection, id, req, overrideAccess: true, draft: true, depth: 0 })
        const content = Object.fromEntries(fields.map(key => [key, Reflect.get(draft, key)]))
        if (taxonomy) requireSnapshotSlug(content.slug)
        if (routable) try { assertHomeRoute(slug, content) } catch (error) { invalid((error as Error).message) }
        const refs = validateContent(schema, content, true)
        await authorizeReferences(req, refs, site, slug, id, publishedOnly, !taxonomy)
        if (slug === 'pages') await assertPageRoute(db, site, content, 'draft')
        if (routable) {
          await reserveRoute(req, site, slug, id, content.pathname)
          const old = await db.execute<{ pathname: string }>(sql`SELECT pathname FROM route_claims WHERE site_id = ${site} AND collection = ${slug} AND document_id = ${id} AND state = 'published'`)
          const change = content.routeChange as { reason?: string; note?: string; decision?: string } | undefined
          if (old.rows[0] && old.rows[0].pathname !== content.pathname && (!change?.reason?.trim() || !change.note?.trim() || !change.decision)) invalid('Documente motivo, decisión e impacto del cambio de URL antes de enviar a revisión')
        }
        submittedPolicy = await selectedPolicy(req, site, slug)
        next = 'in-review'
      } else if (action === 'approve' || action === 'reject') {
        if (state !== 'in-review') invalid('Version must be in review')
        if (resource.author_id === actor) throw new APIError('Author cannot review their own version', 403)
        // A legacy in-review snapshot may predate a stricter completion rule.
        // Reject remains available; approval must meet the current contract.
        if (action === 'approve') {
          if (!reviewedSnapshot) invalid('Native snapshot required')
          const content = Object.fromEntries(fields.map(key => [key, Reflect.get(reviewedSnapshot, key)]))
          if (taxonomy) requireSnapshotSlug(content.slug)
          const refs = validateContent(schema, content, true)
          await authorizeReferences(req, refs, site, slug, id, publishedOnly, !taxonomy)
          if (slug === 'pages') validateComponents(content.sections, true)
        }
        next = action === 'approve' ? await checkPolicy(req, slug, site, id, version, 'approve', actor, resource.author_id) : 'rejected'
      } else if (action === 'return') {
        if (!['in-review', 'approved', 'rejected'].includes(state)) invalid('Review state required')
        next = 'draft'
      } else if (action === 'publish') {
        if (state !== 'approved') invalid('Current version approval required')
        await checkPolicy(req, slug, site, id, version, 'publish', actor, resource.author_id)
        // Check the most recent transition, including returns/rejections, for THIS revision.
        const decision = await db.execute<{ action: string; actor_id: number }>(sql`SELECT action, actor_id FROM editorial_events
          WHERE collection = ${slug} AND document_id = ${id} AND version_id = ${version} ORDER BY id DESC LIMIT 1`)
        if (decision.rows[0]?.action !== 'approve') invalid('Current approval required')
        const reviewer = await db.execute(sql`SELECT m.id FROM site_memberships m JOIN users u ON u.id = m.user_id
          WHERE m.user_id = ${decision.rows[0].actor_id} AND m.site_id = ${site} AND m.role = 'reviewer'
          AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`)
        if (!reviewer.rows.length) invalid('Approving reviewer authority was revoked')
        if (!reviewedSnapshot) invalid('Native snapshot required')
        const content = Object.fromEntries(fields.map(key => [key, Reflect.get(reviewedSnapshot, key)]))
        if (routable) try { assertHomeRoute(slug, content) } catch (error) { invalid((error as Error).message) }
        const refs = validateContent(schema, content, true)
        // Private collections retain same-site checks without requiring route claims.
        await authorizeReferences(req, refs, site, slug, id, routable || publishedOnly || publishedOnPublish, true)
        if (slug === 'pages') await assertPageRoute(db, site, content, 'published')
        if (slug === 'categories') await assertCategoryRoutesStable(db, site, id, { slug: content.slug, parent: content.parent })
        if (taxonomy) {
          await protectTermParent(db, slug, id, content.parent, 'published')
          await claimTermSlug(db, slug, site, id, requireSnapshotSlug(content.slug), true)
        }
        if (routable) await publishRoute(req, site, slug, id, version, actor, decision.rows[0].actor_id, reviewedSnapshot)
        await saveReferences(req, refs, slug, id, 'published')
        // Publish the exact stored native snapshot, never content supplied by the publisher.
        writes.add(req)
        await payload.update({ collection, id, req, overrideAccess: false, draft: false,
          data: { ...Object.fromEntries(fields.map(key => [key, Reflect.get(reviewedSnapshot, key)])), site, _status: 'published' } as Partial<DataFromCollectionSlug<CollectionSlug>>, depth: 0 })
        writes.delete(req)
        next = 'published'
      }
      await db.execute(sql`UPDATE editorial_resources SET state = ${next} WHERE collection = ${slug} AND document_id = ${id}`)
    }
    await attest(db, 'editorial_events', { collection: slug, document_id: id, version_id: version, actor_id: actor, action: String(action),
      policy_id: submittedPolicy, previous_slug: slugChange?.from ?? null, next_slug: slugChange?.to ?? null, site_id: site })
    await db.execute(sql`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action, previous_slug, next_slug, policy_id)
      VALUES (${slug}, ${id}, ${version}, ${actor}, ${String(action)}, ${slugChange?.from ?? null}, ${slugChange?.to ?? null}, ${submittedPolicy})`)
    await payload.db.commitTransaction(transactionID)
    return { id, version, state: next }
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  } finally {
    writes.delete(req)
  }
}
