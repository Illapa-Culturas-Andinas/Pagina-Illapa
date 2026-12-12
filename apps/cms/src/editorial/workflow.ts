import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, type CollectionSlug, type PayloadRequest, type RequiredDataFromCollectionSlug, type DataFromCollectionSlug } from 'payload'
import { currentActor, lockAuthority, preauthenticate, transactionDB } from './authority'
import { editorialUnavailable, requireEditorialCapability, userCanEditorial } from '../access/permissions'
import { pageCapabilities } from '../access/capabilities'
import { authorizeReferences, draftInput, saveReferences, validateContent } from './content'
import { assertHomeRoute, normalizePathname } from '../routing/pathname'
import { publishRoute, reserveRoute } from '../routing/registry'
import { isRetiredField, isTaxonomy } from '../collections/content/fields'
import { settingsWriteData } from '../collections/siteSettingsPolicy'
import { claimTermSlug, normalizeTermSlug, protectTermParent, requireSnapshotSlug } from './taxonomy'
import { fingerprint, fingerprintAlgorithm, verifiesFingerprint } from './fingerprint'
import { directPublicationPolicy, selectedPolicy, checkPolicy } from './policy'
import { attest } from '../operations/attestation'
import { assertCategoryDepth, assertCategoryPathsFree, assertCategoryRoutesStable, assertLandingPage, assertNotCategoryPath, assertPageRoute, derivePageRoute, derivesRoute } from './pageRoutes'
import { resolvePageProfile } from '../profiles/resolve'
import { publishedDestination } from '../profiles/published-reference'
import { transactionReadContext } from '../public/snapshot'
import { parseProfileData, ProfileDataError } from '../profiles/validate'
import type { ProfileDefinition } from '../profiles/model'
import { assertLegacyWritable } from './legacyFreeze'
import { assertInstanceIdentity } from './components'
import { assertPageComponents } from './componentPolicy'
import { effectiveSections, type DB } from './composition/store'
import { activeSiteKey } from './activeSite'

const writes = new WeakSet<PayloadRequest>()
export const isEditorialWrite = (req: PayloadRequest) => writes.has(req)
type State = 'draft' | 'in-review' | 'approved' | 'published' | 'rejected'
type Resource = { document_id: string; site_id: number; version_id: string; author_id: number; state: State }

function invalid(message: string): never { throw new APIError(message, 409) }
/** HU-07 · Campos que una restauración no toca: conservan el valor del borrador vigente. */
const restoreKeeps = ['pathname', 'routeChange', 'slug', 'primaryCategory', 'categories', 'tags', 'template', 'pageKind', 'profileDefinition', 'profileVersion'] as const
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new APIError('Object required', 400)
  return value as Record<string, unknown>
}

export { fingerprint } from './fingerprint'

/** ADR-007 M2: the owner-run data migration (migration/legacy/runner.ts) writes
 * native page documents outside the editorial command. The grant is refused
 * unless the PostgreSQL session of the request's transaction is the schema
 * owner (outside the runtime trust boundary, like any migration); the runtime
 * role can never obtain it. */
export async function ownerMigrationWrite<T>(req: PayloadRequest, run: () => Promise<T>): Promise<T> {
  if (!req.transactionID) throw new APIError('Owner migration requires a transaction', 500)
  const db = await transactionDB(req)
  const { rows: [session] } = await db.execute<{ owner: boolean }>(sql`SELECT pg_has_role(session_user,
    (SELECT relowner FROM pg_class WHERE oid = 'pages'::regclass), 'MEMBER') AS owner`)
  if (session?.owner !== true) throw new APIError('Only the schema owner may run the content migration', 403)
  writes.add(req)
  try { return await run() } finally { writes.delete(req) }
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
  // HU-07 (RF-22): restaurar una publicación anterior crea un borrador nuevo. Es
  // una edición: se autoriza y se registra como `edit` (la base de datos no
  // conoce otra acción), con contenido que aporta el servidor, no quien llama.
  if (typeof action !== 'string' || !Object.hasOwn(pageCapabilities, action) && action !== 'restore') {
    throw new APIError('Unknown editorial action', 400)
  }
  const restoring = action === 'restore'
  if (restoring && slug !== 'pages') throw new APIError('Solo las páginas admiten restaurar una versión publicada.', 400)
  const allowed = ['action', 'id', 'expectedVersion', ...(action === 'create' ? ['siteId', 'content'] : action === 'edit' ? ['content'] : restoring ? ['version'] : [])]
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
  const settings = slug === 'site-settings'
  const evidenceKind = settings ? 'site-settings' : taxonomy ? 'taxonomy' : undefined
  const publishedOnly = config.custom?.illapaEditorial?.publishedReferencesOnly === true
  const publishedOnPublish = config.custom?.illapaEditorial?.publishedReferencesOnPublish === true
  const schema = config.fields.filter(field => 'name' in field && fields.includes(field.name))
  const req = await createLocalReq({ user: incoming.user ?? undefined, req: { headers: incoming.headers } }, payload)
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
      if (!resource) throw editorialUnavailable()
    }
    let site = resource?.site_id
    if (action === 'create') {
      if (typeof command.siteId !== 'string') throw new APIError('siteId required', 400)
      const result = await db.execute<{ id: number }>(sql`SELECT id FROM sites WHERE site_id = ${command.siteId}`)
      site = result.rows[0]?.id
      if (!site) throw editorialUnavailable()
    }
    if (!site) throw editorialUnavailable()
    const actor = await requireEditorialCapability(req, site, slug, (restoring ? 'edit' : action) as keyof typeof pageCapabilities)
    const direct = action === 'publish-direct'
    const publishing = action === 'publish' || direct
    const publicationMode = publishing ? direct ? 'direct' : 'reviewed' : null
    // HU-07: una restauración se registra como la edición que es; su origen queda en editorial_restorations.
    const recordedAction = publishing ? 'publish' : restoring ? 'edit' : action
    // ADR-007 §2.2 (after the role check, so inaccessible resources stay a uniform 403):
    // a browser request carrying an active site may only operate on
    // that site. Server callers without the preference keep membership scope.
    const preference = activeSiteKey(incoming.headers?.get?.('cookie'))
    if (preference) {
      const target = await db.execute<{ site_id: string }>(sql`SELECT site_id FROM sites WHERE id = ${site}`)
      if (target.rows[0]?.site_id !== preference) throw new APIError('El documento pertenece a otro sitio que el sitio activo. Seleccione su sitio en la cabecera.', 409)
    }
    // Hold a shared row lock through commit. Concurrent status changes either
    // finish first and are observed here, or wait for this editorial operation.
    const lifecycle = await db.execute<{ status: 'draft' | 'active' | 'archived' }>(sql`SELECT status FROM sites WHERE id = ${site} FOR SHARE`)
    const status = lifecycle.rows[0]?.status
    if (!status) throw editorialUnavailable()
    if (status === 'archived' || publishing && status !== 'active') {
      throw new APIError('Site lifecycle does not allow this editorial action', 409)
    }
    if (resource && resource.version_id !== command.expectedVersion) invalid('Stale version')
    await assertLegacyWritable(db, site, slug, resource?.document_id ?? null)
    // Native IDs are server-generated; a digest additionally detects an in-place
    // change to their content through future adapter/version behavior.
    let snapshot: object | undefined
    let snapshotHash: string | undefined
    if (resource && (action === 'approve' || action === 'reject' || publishing)) {
      const latest = await payload.findVersions({ collection, req, overrideAccess: true, where: { parent: { equals: resource.document_id } }, sort: '-id', limit: 1, depth: 0 })
      const evidence = await db.execute<{ content_hash: string; fingerprint_algorithm: string }>(sql`SELECT content_hash, fingerprint_algorithm FROM editorial_revisions
        WHERE collection = ${slug} AND document_id = ${resource.document_id} AND version_id = ${resource.version_id}`)
      if (String(latest.docs[0]?.id) !== resource.version_id || !latest.docs[0] ||
        !verifiesFingerprint(latest.docs[0].version, fields, site, evidence.rows[0], evidenceKind)) invalid('Native revision changed')
      snapshot = latest.docs[0].version
      snapshotHash = evidence.rows[0].content_hash
    }
    let recordedPolicy: number | null = null
    let next: State = 'draft'
    let version = resource?.version_id ?? ''
    let id = resource?.document_id ?? ''
    let slugChange: { from: string | null; to: string } | undefined
    // TER-47 (A3): references of the components a page revision publishes; the
    // others are retained editorial data (composition/store.ts effectiveSections).
    const effective = (content: Record<string, unknown>) => slug === 'pages' ? effectiveSections(db as unknown as DB, id || null, content.template, content.sections) : Promise.resolve(null)
    // ADR-007 §2.4: the profile a page version declares structures its profileData.
    const profileOf = async (content: Record<string, unknown>): Promise<ProfileDefinition | null> => {
      if (slug !== 'pages') return null
      const publishedReference = publishing || action === 'approve'
      const profile = await resolvePageProfile(db, site, content, publishedReference ? 'public' : 'working')
      const parent = content.profileData && typeof content.profileData === 'object' && 'parent' in content.profileData ? content.profileData.parent : null
      if (publishedReference && profile.pageKind === 'destination' && parent != null &&
        !await publishedDestination(transactionReadContext(payload, req, db), site, parent)) {
        throw new APIError('El destino relacionado debe ser una página Destino publicada del mismo sitio.', 409)
      }
      return profile
    }
    let restored: { version: string; hash: string } | undefined
    if (action === 'create' || action === 'edit' || restoring) {
      const previous = action === 'create' ? {} : await payload.findByID({ collection, id, req, overrideAccess: true, draft: true, depth: 0 })
      let raw: Record<string, unknown>
      if (restoring) {
        // HU-07 (RF-22): el contenido no viene de quien llama, sino de una
        // publicación anterior de esta misma página, verificada contra su huella.
        if (!resource || !['draft', 'rejected', 'published'].includes(resource.state)) invalid('La página tiene una revisión en curso. Devuélvala a borrador antes de restaurar una versión publicada.')
        const source = command.version
        if (typeof source !== 'string' || !/^[1-9]\d{0,15}$/.test(source)) throw new APIError('Indique la versión publicada que desea restaurar.', 400)
        if (source === resource.version_id) invalid('Esa versión ya es la versión vigente de la página.')
        const { rows: [evidence] } = await db.execute<{ content_hash: string; fingerprint_algorithm: string }>(sql`
          SELECT r.content_hash, r.fingerprint_algorithm FROM editorial_revisions r
          WHERE r.collection = ${slug} AND r.document_id = ${id} AND r.version_id = ${source} AND r.site_id = ${site}
            AND EXISTS (SELECT 1 FROM editorial_events e WHERE e.collection = r.collection AND e.document_id = r.document_id
              AND e.version_id = r.version_id AND e.action = 'publish')`)
        if (!evidence) throw new APIError('La versión indicada no es una publicación de esta página.', 404)
        const found = await payload.findVersions({ collection, req, overrideAccess: true, depth: 0, limit: 1,
          where: { and: [{ id: { equals: source } }, { parent: { equals: id } }] } })
        const origin = found.docs[0]
        if (!origin || String(origin.id) !== source || !verifiesFingerprint(origin.version, fields, site, evidence, evidenceKind)) {
          invalid('La versión publicada ya no coincide con la huella que se registró al guardarla; no se puede restaurar.')
        }
        // Ruta, clasificación, plantilla y perfil siguen siendo los del borrador
        // vigente: restaurar recupera el contenido, no reabre rutas ni estructura.
        const relationId = (value: unknown) => String((value && typeof value === 'object' ? Reflect.get(value, 'id') ?? Reflect.get(value, 'value') : value) ?? '')
        for (const [key, label] of [['template', 'la plantilla'], ['pageKind', 'el perfil de contenido'], ['profileDefinition', 'el perfil declarativo']] as const) {
          if (relationId(Reflect.get(origin.version, key)) !== relationId(Reflect.get(previous, key))) {
            invalid(`La versión publicada usaba otro valor para ${label}; su contenido no encaja en la página actual. Restablezca primero ${label} de entonces o copie el contenido a mano.`)
          }
        }
        const kept = new Set<string>([...restoreKeeps, ...schema.filter(isRetiredField).map(field => 'name' in field ? field.name : '')])
        raw = Object.fromEntries(fields.filter(key => !kept.has(key)).map(key => [key, Reflect.get(origin.version, key) ?? null]))
        restored = { version: source, hash: evidence.content_hash }
      } else raw = object(command.content)
      // Retired fields keep historical evidence only: no input, and a new
      // version never inherits their value (collections/content/fields.ts).
      const retired = schema.filter(isRetiredField)
      for (const field of retired) if ('name' in field && Object.hasOwn(raw, field.name)) {
        throw new APIError(String(field.custom?.illapaRetiredReason ?? `El campo ${field.name} está retirado.`), 400)
      }
      // TER-46/47 (A2): an instance identity keeps the type that received it. A
      // restored snapshot carries identities this same page assigned earlier.
      if (slug === 'pages' && !restoring) assertInstanceIdentity(Reflect.get(previous, 'sections'), raw.sections)
      const content = draftInput(schema, raw)
      if (!Object.keys(content).length || Object.keys(content).some(key => !fields.includes(key))) throw new APIError('Invalid content fields', 400)
      for (const field of retired) if ('name' in field) content[field.name] = null
      if (routable && content.pathname != null) {
        try { content.pathname = normalizePathname(content.pathname) } catch (error) { throw new APIError((error as Error).message, 400) }
      }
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
      let profile: ProfileDefinition | null = null
      if (slug === 'pages') {
        profile = await resolvePageProfile(db, site, merged)
        // Normalized server value; the version of the profile schema is fixed here.
        try { content.profileData = merged.profileData = parseProfileData(profile, merged.profileData, false).data } catch (error) {
          if (error instanceof ProfileDataError) throw new APIError(`Contenido inválido: ${error.message}`, 400)
          throw error
        }
        content.profileVersion = merged.profileVersion = profile.fields.length ? profile.version : null
        if (profile.pageKind !== 'declarative') content.profileDefinition = merged.profileDefinition = null
        const before = Reflect.get(previous, 'profileData') as Record<string, unknown> | null | undefined
        if (Reflect.get(previous, 'pageKind') === 'tour' && before?.productIdentity && (merged.pageKind !== 'tour' ||
          !sameValue((merged.profileData as Record<string, unknown> | null)?.productIdentity, before.productIdentity))) {
          invalid('La identidad del producto de un tour es estable; cree otra página si corresponde')
        }
      }
      // ADR-007: unified pages (slug or primary category, or created without a
      // typed route) get a server-derived route. Legacy pages without
      // slug or category keep their reviewed pathname until an editor opts in.
      if (slug === 'pages') {
        if (derivesRoute(merged) || derivesRoute(previous) || action === 'create' && (merged.pathname == null || merged.pathname === '')) {
          const pathname = await derivePageRoute(db, site, merged, 'draft')
          content.pathname = merged.pathname = pathname
          if (merged.slug !== undefined) content.slug = merged.slug
        } else await assertNotCategoryPath(db, site, merged.pathname)
        await assertPageComponents(req, site, { ...merged, id: id || null }, false)
      }
      if (slug === 'categories') {
        await assertCategoryDepth(db, site, merged.parent)
        if (id) await assertCategoryRoutesStable(db, site, id, { slug: merged.slug, parent: merged.parent })
        await assertCategoryPathsFree(db, site, id || null, { slug: merged.slug, parent: merged.parent })
        await assertLandingPage(db, site, id || null, merged.landingPage, 'draft')
      }
      if (routable) { try { assertHomeRoute(slug, merged) } catch (error) { throw new APIError((error as Error).message, 400) } }
      const settingsWrite = settings ? { previous } : undefined
      const refs = validateContent(schema, merged, false, await effective(merged), settingsWrite, profile)
      await authorizeReferences(req, refs, site, slug, id, publishedOnly)
      if (taxonomy && id) await protectTermParent(db, slug, id, merged.parent, 'draft')
      writes.add(req)
      const data = { ...(settings ? settingsWriteData(content) : content), site, _status: 'draft' as const }
      const doc = action === 'create'
        ? await payload.create({ collection, data: data as unknown as RequiredDataFromCollectionSlug<CollectionSlug>, req, overrideAccess: false, draft: true, depth: 0 })
        : await payload.update({ collection, id, data: data as Partial<DataFromCollectionSlug<CollectionSlug>>, req, overrideAccess: false, draft: true, depth: 0 })
      writes.delete(req)
      id = String(doc.id)
      const versions = await payload.findVersions({ collection, req, overrideAccess: true, where: { parent: { equals: doc.id } }, sort: '-id', limit: 1, depth: 0 })
      if (!versions.docs[0]) throw new APIError('Native version missing', 500)
      version = String(versions.docs[0].id)
      const saved = Object.fromEntries(fields.map(key => [key, Reflect.get(versions.docs[0].version, key)]))
      const savedRefs = validateContent(schema, saved, false, await effective(saved), settingsWrite, await profileOf(saved))
      await authorizeReferences(req, savedRefs, site, slug, id, publishedOnly)
      const hash = fingerprint(versions.docs[0].version, fields, site, evidenceKind)
      await attest(db, 'editorial_revisions', { collection: slug, document_id: id, version_id: version, author_id: actor, site_id: site, content_hash: hash })
      await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash, fingerprint_algorithm)
        VALUES (${slug}, ${id}, ${version}, ${actor}, ${site}, ${hash}, ${fingerprintAlgorithm})`)
      await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
        VALUES (${slug}, ${id}, ${site}, ${version}, ${actor}, 'draft')
        ON CONFLICT (collection, document_id) DO UPDATE SET version_id = EXCLUDED.version_id, author_id = EXCLUDED.author_id, state = 'draft'`)
      if (taxonomy) await claimTermSlug(db, slug, site, id, requireSnapshotSlug(saved.slug), false)
      if (routable) {
        if (saved.pathname) await reserveRoute(req, site, slug, id, saved.pathname)
        else await db.execute(sql`DELETE FROM route_claims WHERE site_id = ${site} AND collection = ${slug} AND document_id = ${id} AND state = 'reserved'`)
      }
      await saveReferences(req, savedRefs, slug, id, 'draft', version)
      if (restored) await db.execute(sql`INSERT INTO editorial_restorations (collection, document_id, version_id, source_version_id, source_content_hash, actor_id)
        VALUES (${slug}, ${id}, ${version}, ${restored.version}, ${restored.hash}, ${actor})`)
    } else {
      if (!resource) throw new APIError('Resource required', 404)
      const state = resource.state
      if (action === 'submit') {
        if (!['draft', 'rejected'].includes(state)) invalid('Draft or rejected version required')
        const draft = await payload.findByID({ collection, id, req, overrideAccess: true, draft: true, depth: 0 })
        const content = Object.fromEntries(fields.map(key => [key, Reflect.get(draft, key)]))
        if (taxonomy) requireSnapshotSlug(content.slug)
        if (routable) try { assertHomeRoute(slug, content) } catch (error) { invalid((error as Error).message) }
        const profile = await profileOf(content)
        const refs = validateContent(schema, content, true, await effective(content), settings ? {} : undefined, profile)
        await authorizeReferences(req, refs, site, slug, id, publishedOnly, !taxonomy)
        if (slug === 'pages') {
          await assertPageComponents(req, site, { ...content, id }, true)
          await assertPageRoute(db, site, content, 'draft')
        }
        if (routable) {
          await reserveRoute(req, site, slug, id, content.pathname)
          const old = await db.execute<{ pathname: string }>(sql`SELECT pathname FROM route_claims WHERE site_id = ${site} AND collection = ${slug} AND document_id = ${id} AND state = 'published'`)
          const change = content.routeChange as { reason?: string; note?: string; decision?: string } | undefined
          if (old.rows[0] && old.rows[0].pathname !== content.pathname && (!change?.reason?.trim() || !change.note?.trim() || !change.decision)) invalid('Documente motivo, decisión e impacto del cambio de URL antes de enviar a revisión')
        }
        recordedPolicy = await selectedPolicy(req, site, slug, profile?.key ?? null)
        next = 'in-review'
      } else if (action === 'approve' || action === 'reject') {
        if (state !== 'in-review') invalid('Version must be in review')
        if (resource.author_id === actor) throw new APIError('Author cannot review their own version', 403)
        // A legacy in-review snapshot may predate a stricter completion rule.
        // Reject remains available; approval must meet the current contract.
        if (action === 'approve') {
          if (!snapshot) invalid('Native snapshot required')
          const content = Object.fromEntries(fields.map(key => [key, Reflect.get(snapshot, key)]))
          if (taxonomy) requireSnapshotSlug(content.slug)
          const refs = validateContent(schema, content, true, await effective(content), settings ? {} : undefined, await profileOf(content))
          await authorizeReferences(req, refs, site, slug, id, publishedOnly, !taxonomy)
          if (slug === 'pages') await assertPageComponents(req, site, { ...content, id }, true)
        }
        next = action === 'approve' ? await checkPolicy(req, slug, site, id, version, 'approve', actor, resource.author_id) : 'rejected'
      } else if (action === 'return') {
        if (!['in-review', 'approved', 'rejected'].includes(state)) invalid('Review state required')
        next = 'draft'
      } else if (publishing) {
        if (!snapshot || !snapshotHash) invalid('Native snapshot required')
        const content = Object.fromEntries(fields.map(key => [key, Reflect.get(snapshot, key)]))
        const profile = await profileOf(content)
        let reviewer: number | null = null
        if (direct) {
          if (!['draft', 'rejected'].includes(state)) invalid('La publicación directa requiere un borrador vigente.')
          recordedPolicy = await directPublicationPolicy(req, site, slug, profile?.key)
        } else {
          if (state !== 'approved') invalid('Current version approval required')
          await checkPolicy(req, slug, site, id, version, 'publish', actor, resource.author_id)
          const { rows: [decision] } = await db.execute<{ action: string; actor_id: number }>(sql`SELECT action, actor_id FROM editorial_events
            WHERE collection = ${slug} AND document_id = ${id} AND version_id = ${version} ORDER BY id DESC LIMIT 1`)
          if (decision?.action !== 'approve') invalid('Current approval required')
          if (!await userCanEditorial(db, decision.actor_id, site, slug, 'approve')) invalid('Approving reviewer authority was revoked')
          reviewer = decision.actor_id
        }
        if (routable) try { assertHomeRoute(slug, content) } catch (error) { invalid((error as Error).message) }
        const refs = validateContent(schema, content, true, await effective(content), settings ? {} : undefined, profile)
        // Private collections retain same-site checks without requiring route claims.
        await authorizeReferences(req, refs, site, slug, id, routable || publishedOnly || publishedOnPublish, true)
        if (slug === 'pages') {
          await assertPageComponents(req, site, { ...content, id }, true)
          await assertPageRoute(db, site, content, 'published')
          if (!derivesRoute(content)) await assertNotCategoryPath(db, site, content.pathname, 'published')
        }
        if (slug === 'categories') {
          await assertCategoryRoutesStable(db, site, id, { slug: content.slug, parent: content.parent })
          await assertCategoryPathsFree(db, site, id, { slug: content.slug, parent: content.parent }, 'published')
          await assertLandingPage(db, site, id, content.landingPage, 'published')
        }
        if (taxonomy) {
          await protectTermParent(db, slug, id, content.parent, 'published')
          await claimTermSlug(db, slug, site, id, requireSnapshotSlug(content.slug), true)
        }
        if (routable) await publishRoute(req, site, slug, id, version, actor, reviewer, snapshot, snapshotHash)
        await saveReferences(req, refs, slug, id, 'published', version)
        // Publish the exact stored native snapshot, never content supplied by the publisher.
        writes.add(req)
        await payload.update({ collection, id, req, overrideAccess: false, draft: false,
          data: { ...(settings ? settingsWriteData(content) : content), site, _status: 'published' } as Partial<DataFromCollectionSlug<CollectionSlug>>, depth: 0 })
        writes.delete(req)
        next = 'published'
      }
      await db.execute(sql`UPDATE editorial_resources SET state = ${next} WHERE collection = ${slug} AND document_id = ${id}`)
    }
    await attest(db, 'editorial_events', { collection: slug, document_id: id, version_id: version, actor_id: actor, action: recordedAction,
      policy_id: recordedPolicy, previous_slug: slugChange?.from ?? null, next_slug: slugChange?.to ?? null, site_id: site, publication_mode: publicationMode })
    await db.execute(sql`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action, previous_slug, next_slug, policy_id, publication_mode)
      VALUES (${slug}, ${id}, ${version}, ${actor}, ${recordedAction}, ${slugChange?.from ?? null}, ${slugChange?.to ?? null}, ${recordedPolicy}, ${publicationMode})`)
    await payload.db.commitTransaction(transactionID)
    return { id, version, state: next }
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  } finally {
    writes.delete(req)
  }
}
