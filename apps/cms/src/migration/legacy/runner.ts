import { createHash, randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type CollectionSlug, type Field, type Payload, type PayloadRequest } from 'payload'
import { fingerprint, fingerprintAlgorithm, verifiesFingerprint } from '../../editorial/fingerprint'
import { saveReferences, validateContent } from '../../editorial/content'
import { ownerMigrationWrite } from '../../editorial/workflow'
import { builtinProfiles } from '../../profiles/model'
import { parseProfileData } from '../../profiles/validate'
import { readPublicContent } from '../../public/v1'
import { readListing } from '../../public/catalog'
import { readSettings } from '../../public/settings'
import { PublicReadError } from '../../public/query'
import { isLegacyCollection, legacyCollections, legacyProfile, LegacyMappingError, pageFromLegacy, type LegacyCollection } from './map'

/** ADR-007 M2 + M4 (TER-37/38), owner-run (docs/runbooks/LEGACY_CONTENT_MIGRATION.md).
 *
 * apply(site):
 *   1. freezes the former collections of the site (M4, application and
 *      PostgreSQL) and records the run;
 *   2. records the public v1 output of the site (every legacy route, listings
 *      and settings) as the equivalence baseline;
 *   3. in ONE transaction: a page per former document (reused after a rollback),
 *      new page versions copied from the approved legacy snapshots (published
 *      and, if newer, the current draft), their own revision evidence and
 *      digests, references, the attested transfer of published and reserved
 *      routes (historical `previous` reservations stay with the former owner)
 *      and the correspondence rows. Any failure rolls the whole site back;
 *   4. reconciles counts, routes, media, digests and the v1 output; a mismatch
 *      rolls the site back automatically (unless disabled) and is reported.
 * Re-running is idempotent: mapped documents are not copied again.
 * rollback(site) returns routes to the former owners with attested events,
 * withdraws the copies from publication and unfreezes the site; nothing is
 * deleted and approved evidence is never rewritten. M5 is not implemented. */

type Row = Record<string, unknown>
type DB = Payload['db']['drizzle']
type Legacy = { collection: LegacyCollection; document_id: string; version_id: string; author_id: number; state: string
  published_pathname: string | null; published_version: string | null; published_hash: string | null; published_author: number | null
  actor_id: number | null; reviewer_id: number | null; publication_mode: string | null }
type MapRow = { legacy_collection: LegacyCollection; legacy_id: string; page_id: string; state: string; legacy_pathname: string | null
  legacy_published_version: string | null; legacy_content_hash: string | null; legacy_version: string; page_version: string | null; page_draft_version: string | null }

export type Baseline = { content: Record<string, string>; listings: Record<string, string>; settings: string }
export type Reconciliation = { ok: boolean; issues: string[]; counts: Record<string, number>; v1: { routes: number; identical: number; different: string[] } }
export type RunReport = { runId: string; siteId: string; operation: 'apply' | 'rollback'; phase: string; copied: number; transferred: number
  skipped: number; reconciliation?: Reconciliation; rolledBack?: boolean; error?: string }
export type ApplyOptions = { autoRollback?: boolean
  /** Called after each document is copied inside the copy transaction (tests inject interruptions here). */
  onDocument?: (document: { collection: LegacyCollection; id: string; page: string }) => void | Promise<void> }

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const listingModels = [...legacyCollections, 'pages'] as const

async function assertOwner(payload: Payload) {
  const { rows: [row] } = await payload.db.pool.query<{ owner: boolean }>(`SELECT pg_has_role(current_user,
    (SELECT relowner FROM pg_class WHERE oid = 'pages'::regclass), 'MEMBER') AS owner`)
  if (!row?.owner) throw new Error('The legacy content migration runs only with the schema owner connection (see runbook)')
}

async function transaction<T>(payload: Payload, run: (req: PayloadRequest, db: DB) => Promise<T>): Promise<T> {
  const req = await createLocalReq({}, payload)
  const id = await payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (id == null) throw new Error('Transactions required')
  req.transactionID = id
  try {
    const db = payload.db.sessions?.[id]?.db as DB | undefined
    if (!db) throw new Error('Transaction session missing')
    const result = await run(req, db)
    await payload.db.commitTransaction(id)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(id)
    throw error
  }
}

async function siteOf(payload: Payload, siteId: string) {
  const { rows: [site] } = await payload.db.pool.query<{ id: number; status: string }>('SELECT id, status::text AS status FROM sites WHERE site_id = $1', [siteId])
  if (!site) throw new Error(`Unknown site ${siteId}`)
  return site
}

const fieldsOf = (payload: Payload, collection: CollectionSlug): readonly string[] => payload.collections[collection].config.custom?.illapaEditorial?.contentFields
const schemaOf = (payload: Payload, collection: CollectionSlug): Field[] =>
  payload.collections[collection].config.fields.filter(field => 'name' in field && fieldsOf(payload, collection).includes(field.name))

async function legacyDocuments(db: DB, site: number): Promise<Legacy[]> {
  return (await db.execute<Legacy>(sql`SELECT r.collection, r.document_id, r.version_id, r.author_id, r.state,
      c.pathname AS published_pathname, e.version_id AS published_version, ev.content_hash AS published_hash, ev.author_id AS published_author,
      e.actor_id, e.reviewer_id, e.publication_mode
    FROM editorial_resources r
    LEFT JOIN route_claims c ON c.site_id = r.site_id AND c.collection = r.collection AND c.document_id = r.document_id AND c.state = 'published'
    LEFT JOIN LATERAL (SELECT version_id, actor_id, reviewer_id, publication_mode FROM route_events WHERE site_id = r.site_id AND collection = r.collection
      AND document_id = r.document_id AND pathname = c.pathname ORDER BY id DESC LIMIT 1) e ON c.pathname IS NOT NULL
    LEFT JOIN editorial_revisions ev ON ev.collection = r.collection AND ev.document_id = r.document_id AND ev.version_id = e.version_id
    WHERE r.site_id = ${site} AND r.collection IN ('tours','destinations','experiences','articles')
    ORDER BY r.collection, r.document_id::bigint`)).rows
}

async function nativeVersions(payload: Payload, req: PayloadRequest | undefined, collection: CollectionSlug, ids: string[]) {
  if (!ids.length) return new Map<string, Row>()
  const result = await payload.findVersions({ collection, req, overrideAccess: true, depth: 0, pagination: false, limit: ids.length, where: { id: { in: ids } } })
  return new Map(result.docs.map(doc => [String(doc.id), doc.version as unknown as Row]))
}

async function settle<T>(read: () => Promise<T>): Promise<string> {
  try { return digest(await read()) } catch (error) {
    if (error instanceof PublicReadError) return `status:${error.status}`
    throw error
  }
}

/** Public v1 output of the site: every legacy route, the listings and the settings. */
export async function publicBaseline(payload: Payload, siteId: string, pathnames: readonly string[]): Promise<Baseline> {
  const content: Record<string, string> = {}
  for (const pathname of pathnames) content[pathname] = await settle(() => readPublicContent(payload, siteId, pathname))
  const listings: Record<string, string> = {}
  for (const model of listingModels) for (let page = 1; page <= 100; page++) {
    let next: number | null = null
    listings[`${model}:${page}`] = await settle(async () => {
      const result = await readListing(payload, { siteId, model, category: null, tag: null, related: null, page, limit: 25 })
      next = result.nextPage
      return result
    })
    if (!next) break
  }
  return { content, listings, settings: await settle(() => readSettings(payload, siteId)) }
}

/** Read-only preflight: what would be copied, transferred and what blocks it. */
export async function planLegacyMigration(payload: Payload, siteId: string) {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const documents = await legacyDocuments(payload.db.drizzle, site.id)
  const mapped = new Map((await payload.db.pool.query<MapRow>('SELECT * FROM legacy_content_map WHERE site_id = $1', [site.id])).rows
    .map(row => [`${row.legacy_collection}:${row.legacy_id}`, row]))
  const issues: string[] = []
  const placeholder = () => 1
  for (const collection of legacyCollections) {
    const docs = documents.filter(doc => doc.collection === collection)
    const versions = await nativeVersions(payload, undefined, collection, [...new Set(docs.flatMap(doc => [doc.version_id, doc.published_version ?? []].flat()))])
    for (const doc of docs) {
      for (const [version, complete] of [[doc.published_version, true], [doc.version_id, false]] as const) {
        if (!version) continue
        const snapshot = versions.get(version)
        if (!snapshot) { issues.push(`${collection} #${doc.document_id}: version ${version} missing`); continue }
        try { parseProfileData(builtinProfiles[legacyProfile[collection]], pageFromLegacy(collection, snapshot, placeholder).profileData, complete) }
        catch (error) { issues.push(`${collection} #${doc.document_id}@${version}: ${(error as Error).message}`) }
      }
    }
  }
  const claims = (await payload.db.pool.query<{ collection: string; state: string; n: number }>(`SELECT collection, state, count(*)::integer AS n FROM route_claims
    WHERE site_id = $1 AND collection IN ('tours','destinations','experiences','articles') GROUP BY collection, state ORDER BY 1, 2`, [site.id])).rows
  return {
    siteId, siteStatus: site.status,
    documents: Object.fromEntries(legacyCollections.map(type => [type, documents.filter(doc => doc.collection === type).length])),
    published: documents.filter(doc => doc.published_version).length,
    alreadyMapped: documents.filter(doc => ['copied', 'transferred'].includes(mapped.get(`${doc.collection}:${doc.document_id}`)?.state ?? '')).length,
    claims, issues,
  }
}

/** Counts, routes, media, digests and v1 equivalence of a migrated site. */
export async function reconcile(payload: Payload, siteId: string, baseline?: Baseline): Promise<Reconciliation> {
  const site = await siteOf(payload, siteId)
  const issues: string[] = []
  const documents = await legacyDocuments(payload.db.drizzle, site.id)
  const rows = (await payload.db.pool.query<MapRow>(`SELECT * FROM legacy_content_map WHERE site_id = $1 AND state IN ('copied','transferred')`, [site.id])).rows
  const byKey = new Map(rows.map(row => [`${row.legacy_collection}:${row.legacy_id}`, row]))
  for (const doc of documents) if (!byKey.has(`${doc.collection}:${doc.document_id}`)) issues.push(`${doc.collection} #${doc.document_id} has no page`)
  const pageFields = fieldsOf(payload, 'pages')
  let verifiedVersions = 0
  for (const row of rows) {
    const legacyFields = fieldsOf(payload, row.legacy_collection)
    // The legacy evidence is intact and still verifies.
    if (row.legacy_published_version) {
      const evidence = (await payload.db.pool.query('SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
        [row.legacy_collection, row.legacy_id, row.legacy_published_version])).rows[0]
      const legacy = (await nativeVersions(payload, undefined, row.legacy_collection, [row.legacy_published_version])).get(row.legacy_published_version)
      if (!legacy || evidence?.content_hash !== row.legacy_content_hash || !verifiesFingerprint(legacy, legacyFields, site.id, evidence)) issues.push(`${row.legacy_collection} #${row.legacy_id}: legacy evidence changed`)
    }
    for (const version of [row.page_version, row.page_draft_version]) {
      if (!version) continue
      const evidence = (await payload.db.pool.query('SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
        ['pages', row.page_id, version])).rows[0]
      const snapshot = (await nativeVersions(payload, undefined, 'pages', [version])).get(version)
      if (!snapshot || !verifiesFingerprint(snapshot, pageFields, site.id, evidence)) issues.push(`pages #${row.page_id}@${version}: digest does not verify`)
      else verifiedVersions++
    }
    if (row.state === 'transferred') {
      const claim = (await payload.db.pool.query('SELECT collection, document_id FROM route_claims WHERE site_id = $1 AND pathname = $2 AND state = $3', [site.id, row.legacy_pathname, 'published'])).rows[0]
      if (claim?.collection !== 'pages' || claim.document_id !== row.page_id) issues.push(`${row.legacy_pathname}: route not owned by its page`)
      const [legacy, page] = [(await nativeVersions(payload, undefined, row.legacy_collection, [row.legacy_published_version!])).get(row.legacy_published_version!),
        (await nativeVersions(payload, undefined, 'pages', [row.page_version!])).get(row.page_version!)]
      const media = (value: Row | undefined) => JSON.stringify((Array.isArray(value?.mediaReferences) ? value.mediaReferences as Row[] : []).map(item => [item.asset, item.usage, item.alt ?? null]))
      if (media(legacy) !== media(page)) issues.push(`${row.legacy_pathname}: media references differ`)
    }
  }
  const legacyPublished = (await payload.db.pool.query<{ n: number }>(`SELECT count(*)::integer AS n FROM route_claims WHERE site_id = $1 AND state = 'published'
    AND collection IN ('tours','destinations','experiences','articles')`, [site.id])).rows[0].n
  const transferred = rows.filter(row => row.state === 'transferred').length
  if (legacyPublished !== 0) issues.push(`${legacyPublished} published legacy routes were not transferred`)
  const v1 = { routes: 0, identical: 0, different: [] as string[] }
  if (baseline) {
    const after = await publicBaseline(payload, siteId, Object.keys(baseline.content))
    for (const [pathname, value] of Object.entries(baseline.content)) {
      v1.routes++
      if (after.content[pathname] === value) v1.identical++
      else v1.different.push(pathname)
    }
    for (const [key, value] of Object.entries(baseline.listings)) if (after.listings[key] !== value) v1.different.push(`listing ${key}`)
    if (after.settings !== baseline.settings) v1.different.push('settings')
    if (v1.different.length) issues.push(`v1 output differs: ${v1.different.join(', ')}`)
  }
  return { ok: issues.length === 0, issues, v1,
    counts: { legacyDocuments: documents.length, mapped: rows.length, transferred, copiedOnly: rows.length - transferred, verifiedPageVersions: verifiedVersions } }
}

async function record(payload: Payload, runId: string, phase: string, report: object, finished = true) {
  await payload.db.pool.query(`UPDATE legacy_migration_runs SET phase = $2, report = $3::jsonb, finished_at = CASE WHEN $4 THEN clock_timestamp() END WHERE id = $1`,
    [runId, phase, JSON.stringify(report), finished])
}

/** M2 copy + attested route transfer + M4 freeze for one site (see module comment). */
export async function applyLegacyMigration(payload: Payload, siteId: string, options: ApplyOptions = {}): Promise<RunReport> {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const runId = randomUUID()
  await payload.db.pool.query(`INSERT INTO legacy_migration_runs (id, site_id, operation, phase) VALUES ($1, $2, 'apply', 'started')`, [runId, site.id])
  await payload.db.pool.query('INSERT INTO legacy_site_freeze (site_id, run_id) VALUES ($1, $2) ON CONFLICT (site_id) DO NOTHING', [site.id, runId])
  const report: RunReport = { runId, siteId, operation: 'apply', phase: 'started', copied: 0, transferred: 0, skipped: 0 }
  // Baseline of the frozen site, read before any copy: every published route
  // (former documents, routes already transferred and native pages that may
  // reference former documents), the listings and the settings.
  const paths = (await payload.db.pool.query<{ pathname: string }>(`SELECT pathname FROM route_claims WHERE site_id = $1 AND state = 'published'
    ORDER BY pathname`, [site.id])).rows.map(row => row.pathname)
  const baseline = await publicBaseline(payload, siteId, paths)
  try {
    await transaction(payload, (req, db) => copySite(payload, req, db, site.id, runId, report, options))
  } catch (error) {
    report.phase = 'failed'; report.error = error instanceof LegacyMappingError ? error.message : (error as Error).message
    await record(payload, runId, 'failed', report)
    throw error
  }
  await record(payload, runId, 'copied', report, false)
  report.reconciliation = await reconcile(payload, siteId, baseline)
  report.phase = report.reconciliation.ok ? 'verified' : 'failed'
  await record(payload, runId, report.phase, report)
  if (!report.reconciliation.ok && options.autoRollback !== false) {
    await rollbackLegacyMigration(payload, siteId)
    report.rolledBack = true
  }
  return report
}

async function copySite(payload: Payload, req: PayloadRequest, db: DB, site: number, runId: string, report: RunReport, options: ApplyOptions) {
  // One migration per site at a time; the editorial authority lock serializes
  // with every editorial write of the CMS.
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext('illapa-legacy-migration'), ${site})`)
  const documents = await legacyDocuments(db, site)
  const existing = new Map((await db.execute<MapRow>(sql`SELECT * FROM legacy_content_map WHERE site_id = ${site}`)).rows
    .map(row => [`${row.legacy_collection}:${row.legacy_id}`, row]))
  const pending = documents.filter(doc => !['copied', 'transferred'].includes(existing.get(`${doc.collection}:${doc.document_id}`)?.state ?? ''))
  report.skipped = documents.length - pending.length
  if (!pending.length) return
  // Payload validates relationships (media, categories, pages) with the read scope
  // of req.user, never with the owner session: the copy reads as a current member
  // of the site who may read its pages and media. It grants nothing; writes stay
  // owner-only and the evidence names the authors of the legacy revisions.
  const { rows: [reader] } = await db.execute<{ id: number }>(sql`SELECT u.id FROM users u
    WHERE illapa_has_site_capability(u.id, ${site}, 'media.read') AND illapa_has_site_capability(u.id, ${site}, 'pages.read') ORDER BY u.id LIMIT 1`)
  if (!reader) throw new LegacyMappingError('No current member of the site can read its pages and media; grant one before migrating')
  req.user = { ...await payload.findByID({ collection: 'users', id: reader.id, req, overrideAccess: true, depth: 0 }), collection: 'users' } as PayloadRequest['user']
  const pages = new Map<string, number>()
  for (const [key, row] of existing) pages.set(key, Number(row.page_id))
  const pageOf = (collection: LegacyCollection, id: string) => pages.get(`${collection}:${id}`) ?? null
  // Pass 1: a page identity for every document (reused after a rollback).
  await ownerMigrationWrite(req, async () => {
    for (const doc of pending) {
      const key = `${doc.collection}:${doc.document_id}`
      if (pages.has(key)) continue
      const shell = await payload.create({ collection: 'pages', req, overrideAccess: true, draft: true, depth: 0,
        data: { site, title: `Migración ${doc.collection} #${doc.document_id}`, pageKind: legacyProfile[doc.collection], _status: 'draft' } as never })
      pages.set(key, Number(shell.id))
    }
  })
  // Revision evidence of migrated versions names the author of the legacy
  // revision they reproduce (provenance), who may no longer hold a membership:
  // the author check is suspended for this owner transaction only.
  await db.execute(sql`ALTER TABLE editorial_revisions DISABLE TRIGGER illapa_editorial_revision_authority`)
  const pageFields = fieldsOf(payload, 'pages'), schema = schemaOf(payload, 'pages')
  const copies: { doc: Legacy; page: string; published: { version: string; hash: string; content: Row } | null; latest: { version: string; content: Row } }[] = []
  for (const collection of legacyCollections) {
    const docs = pending.filter(doc => doc.collection === collection)
    const versions = await nativeVersions(payload, req, collection, [...new Set(docs.flatMap(doc => doc.published_version ? [doc.version_id, doc.published_version] : [doc.version_id]))])
    for (const doc of docs) {
      const page = String(pages.get(`${collection}:${doc.document_id}`))
      const profile = builtinProfiles[legacyProfile[collection]]
      const contentOf = (version: string) => {
        const snapshot = versions.get(version)
        if (!snapshot) throw new LegacyMappingError(`${collection} #${doc.document_id}: version ${version} missing`)
        const content = pageFromLegacy(collection, snapshot, pageOf)
        content.profileData = parseProfileData(profile, content.profileData, false).data
        return content
      }
      const write = async (content: Row, published: boolean, author: number) => {
        await ownerMigrationWrite(req, () => payload.update({ collection: 'pages', id: page, req, overrideAccess: true, draft: !published, depth: 0,
          data: { ...content, site, _status: published ? 'published' : 'draft' } as never }))
        const latest = (await payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, sort: '-id', limit: 1, where: { parent: { equals: page } } })).docs[0]
        const version = String(latest.id)
        const hash = fingerprint(latest.version, pageFields, site)
        await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash, fingerprint_algorithm)
          VALUES ('pages', ${page}, ${version}, ${author}, ${site}, ${hash}, ${fingerprintAlgorithm})`)
        return { version, hash, content: Object.fromEntries(pageFields.map(key => [key, Reflect.get(latest.version, key)])) }
      }
      const published = doc.published_version ? await write(contentOf(doc.published_version), true, doc.published_author ?? doc.author_id) : null
      const latest = doc.version_id !== doc.published_version ? await write(contentOf(doc.version_id), false, doc.author_id) : published!
      // A review in progress belongs to the legacy version: the copy starts as a draft.
      const state = latest === published ? 'published' : 'draft'
      await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
        VALUES ('pages', ${page}, ${site}, ${latest.version}, ${latest === published ? doc.published_author ?? doc.author_id : doc.author_id}, ${state})
        ON CONFLICT (collection, document_id) DO UPDATE SET version_id = EXCLUDED.version_id, author_id = EXCLUDED.author_id, state = EXCLUDED.state`)
      copies.push({ doc, page, published,
        latest: { version: latest.version, content: latest.content } })
    }
  }
  await db.execute(sql`ALTER TABLE editorial_revisions ENABLE TRIGGER illapa_editorial_revision_authority`)
  // Pass 3, once every page resource exists: references, routes and the map.
  for (const { doc, page, published, latest } of copies) {
    const profile = builtinProfiles[legacyProfile[doc.collection]]
    await saveReferences(req, validateContent(schema, latest.content, false, null, undefined, profile), 'pages', page, 'draft', latest.version)
    if (published) await saveReferences(req, validateContent(schema, published.content, false, null, undefined, profile), 'pages', page, 'published', published.version)
    await db.execute(sql`UPDATE route_claims SET collection = 'pages', document_id = ${page}
      WHERE site_id = ${site} AND collection = ${doc.collection} AND document_id = ${doc.document_id}
      AND (state = 'reserved' OR ${published !== null} AND state = 'published')`)
    if (published) {
      await db.execute(sql`INSERT INTO route_events (site_id, collection, document_id, version_id, old_pathname, pathname, actor_id, reviewer_id,
          publication_mode, content_hash, transferred_from_collection, transferred_from_document)
        VALUES (${site}, 'pages', ${page}, ${published.version}, ${doc.published_pathname}, ${doc.published_pathname}, ${doc.actor_id}, ${doc.reviewer_id},
          ${doc.publication_mode ?? 'reviewed'}, ${published.hash}, ${doc.collection}, ${doc.document_id})`)
      report.transferred++
    }
    await db.execute(sql`INSERT INTO legacy_content_map (site_id, legacy_collection, legacy_id, page_id, state, legacy_state, legacy_version,
        legacy_published_version, legacy_content_hash, legacy_pathname, page_version, page_draft_version, run_id)
      VALUES (${site}, ${doc.collection}, ${doc.document_id}, ${page}, ${published ? 'transferred' : 'copied'}, ${doc.state}, ${doc.version_id},
        ${doc.published_version}, ${doc.published_hash}, ${doc.published_pathname}, ${published?.version ?? null},
        ${latest.version === published?.version ? null : latest.version}, ${runId})
      ON CONFLICT (legacy_collection, legacy_id) DO UPDATE SET page_id = EXCLUDED.page_id, state = EXCLUDED.state, legacy_state = EXCLUDED.legacy_state,
        legacy_version = EXCLUDED.legacy_version, legacy_published_version = EXCLUDED.legacy_published_version,
        legacy_content_hash = EXCLUDED.legacy_content_hash, legacy_pathname = EXCLUDED.legacy_pathname, page_version = EXCLUDED.page_version,
        page_draft_version = EXCLUDED.page_draft_version, run_id = EXCLUDED.run_id, migrated_at = clock_timestamp(), rolled_back_at = NULL`)
    report.copied++
    await options.onDocument?.({ collection: doc.collection, id: doc.document_id, page })
  }
  const { rows: [trigger] } = await db.execute<{ enabled: string }>(sql`SELECT tgenabled AS enabled FROM pg_trigger
    WHERE tgrelid = 'editorial_revisions'::regclass AND tgname = 'illapa_editorial_revision_authority'`)
  if (trigger?.enabled !== 'O') throw new Error('Revision authority trigger must be enabled before commit')
}

/** Returns the routes of a site to the former owners and unfreezes it. Refuses
 * when a migrated page was republished or moved since (manual decision). */
export async function rollbackLegacyMigration(payload: Payload, siteId: string): Promise<RunReport> {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const runId = randomUUID()
  await payload.db.pool.query(`INSERT INTO legacy_migration_runs (id, site_id, operation, phase) VALUES ($1, $2, 'rollback', 'started')`, [runId, site.id])
  const report: RunReport = { runId, siteId, operation: 'rollback', phase: 'started', copied: 0, transferred: 0, skipped: 0 }
  try {
    await transaction(payload, async (_req, db) => {
      await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext('illapa-legacy-migration'), ${site.id})`)
      const rows = (await db.execute<MapRow>(sql`SELECT * FROM legacy_content_map WHERE site_id = ${site.id} AND state IN ('copied','transferred') ORDER BY legacy_collection, legacy_id`)).rows
      for (const row of rows) {
        if (row.state === 'transferred') {
          const { rows: [current] } = await db.execute<{ pathname: string; version_id: string; actor_id: number; reviewer_id: number | null; publication_mode: string }>(sql`
            SELECT c.pathname, e.version_id, e.actor_id, e.reviewer_id, e.publication_mode FROM route_claims c
            JOIN LATERAL (SELECT * FROM route_events WHERE site_id = c.site_id AND collection = 'pages' AND document_id = c.document_id ORDER BY id DESC LIMIT 1) e ON true
            WHERE c.site_id = ${site.id} AND c.collection = 'pages' AND c.document_id = ${row.page_id} AND c.state = 'published'`)
          if (current?.pathname !== row.legacy_pathname || current.version_id !== row.page_version) {
            throw new Error(`pages #${row.page_id} was republished after the migration; resolve it editorially before a rollback`)
          }
          await db.execute(sql`UPDATE route_claims SET collection = ${row.legacy_collection}, document_id = ${row.legacy_id}
            WHERE site_id = ${site.id} AND collection = 'pages' AND document_id = ${row.page_id} AND state = 'published'`)
          await db.execute(sql`INSERT INTO route_events (site_id, collection, document_id, version_id, old_pathname, pathname, actor_id, reviewer_id,
              publication_mode, content_hash, transferred_from_collection, transferred_from_document)
            VALUES (${site.id}, ${row.legacy_collection}, ${row.legacy_id}, ${row.legacy_published_version}, ${row.legacy_pathname}, ${row.legacy_pathname},
              ${current.actor_id}, ${current.reviewer_id}, ${current.publication_mode}, ${row.legacy_content_hash}, 'pages', ${row.page_id})`)
          report.transferred++
        }
        // Reservations go back to the former owner's current draft route, if any.
        await db.execute(sql`DELETE FROM route_claims WHERE site_id = ${site.id} AND collection = 'pages' AND document_id = ${row.page_id} AND state = 'reserved'`)
        const legacyDraft = (await nativeVersions(payload, undefined, row.legacy_collection, [row.legacy_version])).get(row.legacy_version)
        if (typeof legacyDraft?.pathname === 'string' && legacyDraft.pathname !== row.legacy_pathname) {
          await db.execute(sql`INSERT INTO route_claims (site_id, pathname, collection, document_id, state)
            VALUES (${site.id}, ${legacyDraft.pathname}, ${row.legacy_collection}, ${row.legacy_id}, 'reserved') ON CONFLICT DO NOTHING`)
        }
        await db.execute(sql`DELETE FROM content_links WHERE collection = 'pages' AND document_id = ${row.page_id}`)
        await db.execute(sql`UPDATE editorial_resources SET state = 'draft' WHERE collection = 'pages' AND document_id = ${row.page_id}`)
        await db.execute(sql`UPDATE legacy_content_map SET state = 'rolled-back', rolled_back_at = clock_timestamp()
          WHERE legacy_collection = ${row.legacy_collection} AND legacy_id = ${row.legacy_id}`)
        report.copied++
      }
      await db.execute(sql`DELETE FROM legacy_site_freeze WHERE site_id = ${site.id}`)
    })
  } catch (error) {
    report.phase = 'failed'; report.error = (error as Error).message
    await record(payload, runId, 'failed', report)
    throw error
  }
  report.phase = 'rolled-back'
  await record(payload, runId, 'rolled-back', report)
  return report
}

export { isLegacyCollection }
