import { createHash, randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type CollectionSlug, type Field, type Payload, type PayloadRequest } from 'payload'
import { fingerprint, fingerprintAlgorithm, verifiesFingerprint } from '../../editorial/fingerprint'
import { saveReferences, validateContent } from '../../editorial/content'
import { ownerMigrationWrite } from '../../editorial/workflow'
import { lockAuthority } from '../../editorial/authority'
import { transactionReadContext, type PublicContext } from '../../public/snapshot'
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
  actor_id: number | null; reviewer_id: number | null; publication_mode: string | null; source_event: string | null }
type MapRow = { legacy_collection: LegacyCollection; legacy_id: string; page_id: string; state: string; legacy_pathname: string | null
  legacy_published_version: string | null; legacy_content_hash: string | null; legacy_version: string; page_version: string | null; page_draft_version: string | null
  original_claims: { pathname: string; state: string }[]; provenance: Row }

export type Baseline = { content: Record<string, string>; listings: Record<string, string>; settings: string }
export type Reconciliation = { ok: boolean; issues: string[]; counts: Record<string, number>; v1: { routes: number; identical: number; different: string[] } }
export type RunReport = { runId: string; siteId: string; actorId: number; operation: 'apply' | 'rollback'; phase: string; copied: number; transferred: number
  skipped: number; alreadyVerified?: boolean; reconciliation?: Reconciliation; rolledBack?: boolean; error?: string }
export type MigrationActorOptions = { actorId?: number }
export type ApplyOptions = MigrationActorOptions & { autoRollback?: boolean
  /** Diagnostic interruption point: the cutover is still uncommitted here. */
  beforeReconcile?: () => void | Promise<void>
  /** Called after each document is copied inside the copy transaction (tests inject interruptions here). */
  onDocument?: (document: { collection: LegacyCollection; id: string; page: string }) => void | Promise<void> }

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const listingModels = [...legacyCollections, 'pages'] as const
const sameClaims = (a: { pathname: string; state: string }[], b: unknown): boolean => Array.isArray(b) &&
  JSON.stringify(a.map(row => [row.pathname, row.state]).sort()) === JSON.stringify(b.map(row => [row.pathname, row.state]).sort())

async function migrationActor(db: DB, site: number, actorId: number | undefined) {
  if (!Number.isSafeInteger(actorId) || actorId! <= 0 || actorId! > 2147483647) {
    throw new LegacyMappingError('Explicit migration actorId is required (ILLAPA_LEGACY_ACTOR); no user is selected implicitly')
  }
  const actor = (await db.execute<{ id: number }>(sql`SELECT u.id FROM users u WHERE u.id = ${actorId}
    AND illapa_has_site_capability(u.id, ${site}, 'media.read') AND illapa_has_site_capability(u.id, ${site}, 'pages.read')
    AND illapa_can_editorial(u.id, ${site}, 'pages', 'create') AND illapa_can_editorial(u.id, ${site}, 'pages', 'edit')
    `)).rows[0]
  if (!actor) throw new LegacyMappingError('Selected migration actor is not currently authorized to create, edit and read pages and read media of this site')
  return actor
}

async function policyIssues(db: DB, site: number) {
  const issues: string[] = []
  for (const collection of legacyCollections) {
    const { rows: [policies] } = await db.execute<{ source: Row | null; target: Row | null }>(sql`SELECT
      (SELECT jsonb_build_object('reviewers', p.reviewers, 'independentPublisher', p.independent_publisher,
        'extraReviewerRole', p.extra_reviewer_role, 'reviewOnly', p.review_only, 'allowDirect', false)
        FROM editorial_policies p WHERE p.id = illapa_current_policy(s.site_id, ${collection}, NULL)) AS source,
      (SELECT jsonb_build_object('reviewers', p.reviewers, 'independentPublisher', p.independent_publisher,
        'extraReviewerRole', p.extra_reviewer_role, 'reviewOnly', p.review_only,
        'allowDirect', illapa_direct_policy(${site}, 'pages', ${legacyProfile[collection]}) IS NOT NULL)
        FROM editorial_policies p WHERE p.id = illapa_current_policy(s.site_id, 'pages', ${legacyProfile[collection]})) AS target
      FROM sites s WHERE s.id = ${site}`)
    // No policy row is the governed default, not an absence of requirements.
    // Compare the effective rules (including direct publication for THIS profile).
    const effective = (policy: Row | null | undefined) => ({ reviewers: policy?.reviewers ?? 1,
      independentPublisher: policy?.independentPublisher ?? false, extraReviewerRole: policy?.extraReviewerRole ?? null,
      reviewOnly: policy?.reviewOnly ?? false, allowDirect: policy?.allowDirect ?? false })
    if (JSON.stringify(effective(policies?.source)) !== JSON.stringify(effective(policies?.target))) {
      issues.push(`${collection} -> pages/${legacyProfile[collection]}: governance differs; configure an equivalent profile policy before cutover (source=${JSON.stringify(policies.source)}, target=${JSON.stringify(policies.target)})`)
    }
  }
  return issues
}

// All statements are module-owned SQL, values stay bound. This small adapter lets
// reconciliation use the same transaction as the cutover, never the pool.
const query = <T extends Record<string, unknown>>(db: DB, statement: string, values: unknown[] = []) =>
  db.execute<T>(sql.join(statement.split(/\$(\d+)/g).map((part, index) => index % 2 ? sql`${values[Number(part) - 1]}` : sql.raw(part)), sql``))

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

async function siteOf(payload: Payload, siteId: string, db = payload.db.drizzle) {
  const { rows: [site] } = await query<{ id: number; status: string }>(db, 'SELECT id, status::text AS status FROM sites WHERE site_id = $1', [siteId])
  if (!site) throw new Error(`Unknown site ${siteId}`)
  return site
}

const fieldsOf = (payload: Payload, collection: CollectionSlug): readonly string[] => payload.collections[collection].config.custom?.illapaEditorial?.contentFields
const schemaOf = (payload: Payload, collection: CollectionSlug): Field[] =>
  payload.collections[collection].config.fields.filter(field => 'name' in field && fieldsOf(payload, collection).includes(field.name))

async function legacyDocuments(db: DB, site: number): Promise<Legacy[]> {
  return (await db.execute<Legacy>(sql`SELECT r.collection, r.document_id, r.version_id, r.author_id, r.state,
      c.pathname AS published_pathname, e.version_id AS published_version, ev.content_hash AS published_hash, ev.author_id AS published_author,
      e.actor_id, e.reviewer_id, e.publication_mode, e.id::text AS source_event
    FROM editorial_resources r
    LEFT JOIN route_claims c ON c.site_id = r.site_id AND c.collection = r.collection AND c.document_id = r.document_id AND c.state = 'published'
    LEFT JOIN LATERAL (SELECT id, version_id, actor_id, reviewer_id, publication_mode FROM route_events WHERE site_id = r.site_id AND collection = r.collection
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
    // A withdrawn or absent representation can legitimately remain absent.
    // Integrity/deadline failures are never evidence of equivalent content.
    if (error instanceof PublicReadError && error.status === 404) return 'status:404'
    throw error
  }
}

/** Public v1 output of the site: every legacy route, the listings and the settings. */
export async function publicBaseline(payload: Payload, siteId: string, pathnames: readonly string[], context?: PublicContext): Promise<Baseline> {
  const content: Record<string, string> = {}
  for (const pathname of pathnames) content[pathname] = await settle(() => readPublicContent(payload, siteId, pathname, context))
  const listings: Record<string, string> = {}
  for (const model of listingModels) for (let page = 1; page <= 100; page++) {
    let next: number | null = null
    listings[`${model}:${page}`] = await settle(async () => {
      const result = await readListing(payload, { siteId, model, category: null, tag: null, related: null, page, limit: 25 }, context)
      next = result.nextPage
      return result
    })
    if (!next) break
  }
  return { content, listings, settings: await settle(() => readSettings(payload, siteId, context)) }
}

/** Read-only preflight: what would be copied, transferred and what blocks it. */
export async function planLegacyMigration(payload: Payload, siteId: string, options: MigrationActorOptions = {}) {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const documents = await legacyDocuments(payload.db.drizzle, site.id)
  const mapped = new Map((await payload.db.pool.query<MapRow>('SELECT * FROM legacy_content_map WHERE site_id = $1', [site.id])).rows
    .map(row => [`${row.legacy_collection}:${row.legacy_id}`, row]))
  const issues: string[] = []
  issues.push(...await policyIssues(payload.db.drizzle, site.id))
  try { await migrationActor(payload.db.drizzle, site.id, options.actorId) }
  catch (error) { if (!(error instanceof LegacyMappingError)) throw error; issues.push(error.message) }
  const placeholder = () => 1
  for (const collection of legacyCollections) {
    const docs = documents.filter(doc => doc.collection === collection)
    const versions = await nativeVersions(payload, undefined, collection, [...new Set(docs.flatMap(doc => [doc.version_id, doc.published_version ?? []].flat()))])
    for (const doc of docs) {
      for (const [version, complete] of [[doc.published_version, true], [doc.version_id, false]] as const) {
        if (!version) continue
        const snapshot = versions.get(version)
        if (!snapshot) { issues.push(`${collection} #${doc.document_id}: version ${version} missing`); continue }
        const evidence = (await payload.db.pool.query('SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id=$3 AND site_id=$4',
          [collection, doc.document_id, version, site.id])).rows[0]
        if (!evidence || !verifiesFingerprint(snapshot, fieldsOf(payload, collection), site.id, evidence)) {
          issues.push(`${collection} #${doc.document_id}@${version}: exact source evidence does not verify`)
        }
        if (complete && doc.source_event) {
          const publication = (await payload.db.pool.query(`SELECT 1 FROM editorial_events WHERE collection=$1 AND document_id=$2
            AND version_id=$3 AND action='publish' AND actor_id=$4 AND publication_mode=$5`,
          [collection, doc.document_id, version, doc.actor_id, doc.publication_mode])).rows[0]
          if (!publication && doc.publication_mode !== 'transfer') issues.push(`${collection} #${doc.document_id}: route event lacks its exact source publication decision`)
        }
        try { parseProfileData(builtinProfiles[legacyProfile[collection]], pageFromLegacy(collection, snapshot, placeholder).profileData, complete) }
        catch (error) { issues.push(`${collection} #${doc.document_id}@${version}: ${(error as Error).message}`) }
      }
    }
  }
  const claims = (await payload.db.pool.query<{ collection: string; state: string; n: number }>(`SELECT collection, state, count(*)::integer AS n FROM route_claims
    WHERE site_id = $1 AND collection IN ('tours','destinations','experiences','articles') GROUP BY collection, state ORDER BY 1, 2`, [site.id])).rows
  return {
    siteId, siteStatus: site.status, actorId: options.actorId ?? null,
    documents: Object.fromEntries(legacyCollections.map(type => [type, documents.filter(doc => doc.collection === type).length])),
    published: documents.filter(doc => doc.published_version).length,
    alreadyMapped: documents.filter(doc => ['copied', 'transferred'].includes(mapped.get(`${doc.collection}:${doc.document_id}`)?.state ?? '')).length,
    claims, issues,
  }
}

/** Counts, routes, media, digests and v1 equivalence of a migrated site. */
export async function reconcile(payload: Payload, siteId: string, baseline?: Baseline, context?: PublicContext): Promise<Reconciliation> {
  const db = context?.db ?? payload.db.drizzle
  const site = await siteOf(payload, siteId, db)
  const issues: string[] = []
  const documents = await legacyDocuments(db, site.id)
  const rows = (await query<MapRow>(db, `SELECT * FROM legacy_content_map WHERE site_id = $1 AND state IN ('copied','transferred')`, [site.id])).rows
  const byKey = new Map(rows.map(row => [`${row.legacy_collection}:${row.legacy_id}`, row]))
  for (const doc of documents) if (!byKey.has(`${doc.collection}:${doc.document_id}`)) issues.push(`${doc.collection} #${doc.document_id} has no page`)
  const pageFields = fieldsOf(payload, 'pages')
  let verifiedVersions = 0
  for (const row of rows) {
    const legacyFields = fieldsOf(payload, row.legacy_collection)
    // The legacy evidence is intact and still verifies.
    if (row.legacy_published_version) {
      const evidence = (await query(db, 'SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
        [row.legacy_collection, row.legacy_id, row.legacy_published_version])).rows[0]
      const legacy = (await nativeVersions(payload, context?.req, row.legacy_collection, [row.legacy_published_version])).get(row.legacy_published_version)
      if (!legacy || evidence?.content_hash !== row.legacy_content_hash || !verifiesFingerprint(legacy, legacyFields, site.id, evidence)) issues.push(`${row.legacy_collection} #${row.legacy_id}: legacy evidence changed`)
    }
    for (const version of [row.page_version, row.page_draft_version]) {
      if (!version) continue
      const evidence = (await query(db, 'SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
        ['pages', row.page_id, version])).rows[0]
      const snapshot = (await nativeVersions(payload, context?.req, 'pages', [version])).get(version)
      if (!snapshot || !verifiesFingerprint(snapshot, pageFields, site.id, evidence)) issues.push(`pages #${row.page_id}@${version}: digest does not verify`)
      else verifiedVersions++
    }
    if (row.state === 'transferred') {
      const claim = (await query(db, 'SELECT collection, document_id FROM route_claims WHERE site_id = $1 AND pathname = $2 AND state = $3', [site.id, row.legacy_pathname, 'published'])).rows[0]
      if (claim?.collection !== 'pages' || claim.document_id !== row.page_id) issues.push(`${row.legacy_pathname}: route not owned by its page`)
      const [legacy, page] = [(await nativeVersions(payload, context?.req, row.legacy_collection, [row.legacy_published_version!])).get(row.legacy_published_version!),
        (await nativeVersions(payload, context?.req, 'pages', [row.page_version!])).get(row.page_version!)]
      const media = (value: Row | undefined) => JSON.stringify((Array.isArray(value?.mediaReferences) ? value.mediaReferences as Row[] : []).map(item => [item.asset, item.usage, item.alt ?? null]))
      if (media(legacy) !== media(page)) issues.push(`${row.legacy_pathname}: media references differ`)
    }
  }
  const legacyPublished = (await query<{ n: number }>(db, `SELECT count(*)::integer AS n FROM route_claims WHERE site_id = $1 AND state = 'published'
    AND collection IN ('tours','destinations','experiences','articles')`, [site.id])).rows[0].n
  const transferred = rows.filter(row => row.state === 'transferred').length
  if (legacyPublished !== 0) issues.push(`${legacyPublished} published legacy routes were not transferred`)
  const v1 = { routes: 0, identical: 0, different: [] as string[] }
  if (!baseline) {
    baseline = (await db.execute<{ baseline: Baseline | null }>(sql`SELECT baseline FROM legacy_migration_runs
      WHERE site_id = ${site.id} AND operation = 'apply' AND baseline IS NOT NULL ORDER BY started_at DESC LIMIT 1`)).rows[0]?.baseline ?? undefined
  }
  if (!baseline) issues.push('Persisted pre-cutover baseline is missing; equivalence cannot be certified')
  if (baseline) {
    const after = await publicBaseline(payload, siteId, Object.keys(baseline.content), context)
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
  await payload.db.pool.query(`UPDATE legacy_migration_runs SET phase = $2, report = $3::jsonb, finished_at = CASE WHEN $4 THEN clock_timestamp() END
    WHERE id = $1 AND phase <> 'verified'`,
    [runId, phase, JSON.stringify(report), finished])
}

type PreparedRun = { id: string; baseline: Baseline | null; phase: string; report: Partial<RunReport> }
function assertRunActor(run: PreparedRun, actorId: number) {
  if (run.report.actorId !== actorId) throw new LegacyMappingError(
    'Frozen migration requires its originally recorded explicit actor; missing or different actor must be resolved through audited recovery')
}
function verifiedNoop(run: PreparedRun, siteId: string, actorId: number): RunReport {
  return { runId: run.id, siteId, actorId, operation: 'apply', phase: 'verified', alreadyVerified: true,
    copied: 0, transferred: 0, skipped: (run.report.copied ?? 0) + (run.report.skipped ?? 0) }
}

/** M2 copy + attested route transfer + M4 freeze for one site (see module comment). */
export async function applyLegacyMigration(payload: Payload, siteId: string, options: ApplyOptions = {}): Promise<RunReport> {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const actor = await migrationActor(payload.db.drizzle, site.id, options.actorId)
  // Freeze and persist the baseline under the same authority guard used by
  // every editorial writer. A crash resumes this exact run and original input.
  const prepared = await transaction(payload, async (req, db) => {
    await lockAuthority(req)
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext('illapa-legacy-migration'), ${site.id})`)
    await migrationActor(db, site.id, actor.id)
    const previous = (await db.execute<PreparedRun>(sql`SELECT r.id, r.baseline, r.phase, r.report FROM legacy_site_freeze f
      JOIN legacy_migration_runs r ON r.id = f.run_id WHERE f.site_id = ${site.id}`)).rows[0]
    if (previous) {
      assertRunActor(previous, actor.id)
      if (!previous.baseline) throw new LegacyMappingError('Existing frozen run has no baseline; restore or reconcile its original evidence before resuming')
      return previous
    }
    const plan = await planLegacyMigration(payload, siteId, options)
    if (plan.issues.length) throw new LegacyMappingError(plan.issues.join('; '))
    const id = randomUUID()
    const report: RunReport = { runId: id, siteId, actorId: actor.id, operation: 'apply', phase: 'started', copied: 0, transferred: 0, skipped: 0 }
    await db.execute(sql`INSERT INTO legacy_migration_runs (id, site_id, operation, phase, report)
      VALUES (${id}, ${site.id}, 'apply', 'started', ${JSON.stringify(report)}::jsonb)`)
    await db.execute(sql`INSERT INTO legacy_site_freeze (site_id, run_id) VALUES (${site.id}, ${id})`)
    const paths = (await db.execute<{ pathname: string }>(sql`SELECT pathname FROM route_claims
      WHERE site_id = ${site.id} AND state = 'published' ORDER BY pathname`)).rows.map(row => row.pathname)
    const baseline = await publicBaseline(payload, siteId, paths, transactionReadContext(payload, req, db))
    await db.execute(sql`UPDATE legacy_migration_runs SET baseline = ${JSON.stringify(baseline)}::jsonb WHERE id = ${id}`)
    return { id, baseline, phase: 'started', report }
  })
  // A verified run certifies the historical cutover. Current editorial activity
  // is legitimate; apply must not recompare it to the pre-cutover baseline.
  if (prepared.phase === 'verified') return verifiedNoop(prepared, siteId, actor.id)
  const runId = prepared.id
  const report: RunReport = { runId, siteId, actorId: actor.id, operation: 'apply', phase: 'started', copied: 0, transferred: 0, skipped: 0 }
  let concurrentVerified: RunReport | undefined
  try {
    await transaction(payload, async (req, db) => {
      await lockAuthority(req)
      const current = (await db.execute<PreparedRun>(sql`SELECT id, baseline, phase, report FROM legacy_migration_runs
        WHERE id = ${runId} FOR UPDATE`)).rows[0]
      if (!current) throw new LegacyMappingError('Prepared migration run is missing')
      assertRunActor(current, actor.id)
      if (current.phase === 'verified') { concurrentVerified = verifiedNoop(current, siteId, actor.id); return }
      await migrationActor(db, site.id, actor.id)
      const governance = await policyIssues(db, site.id)
      if (governance.length) throw new LegacyMappingError(governance.join('; '))
      await copySite(payload, req, db, site.id, runId, report, options)
      await options.beforeReconcile?.()
      // A fresh read cache sees the tentative cutover in this owner transaction.
      report.reconciliation = await reconcile(payload, siteId, prepared.baseline!, transactionReadContext(payload, req, db))
      if (!report.reconciliation.ok) throw new LegacyMappingError(report.reconciliation.issues.join('; '))
      report.phase = 'verified'
      await db.execute(sql`UPDATE legacy_migration_runs SET phase = 'verified', report = ${JSON.stringify(report)}::jsonb,
        finished_at = clock_timestamp() WHERE id = ${runId}`)
    })
  } catch (error) {
    report.phase = 'failed'; report.error = error instanceof LegacyMappingError ? error.message : (error as Error).message
    await record(payload, runId, 'failed', report)
    throw error
  }
  return concurrentVerified ?? report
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
  // Payload validates relationships with the selected operator's current scope,
  // never the owner's privileges or an implicitly chosen user. Global admins
  // remain eligible through the existing capability helpers without membership.
  const reader = await migrationActor(db, site, report.actorId)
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
  // New versions name the actual current migration actor. Historical authors,
  // votes and evidence remain on their original snapshots and in provenance.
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
      const write = async (content: Row, published: boolean) => {
        await ownerMigrationWrite(req, () => payload.update({ collection: 'pages', id: page, req, overrideAccess: true, draft: !published, depth: 0,
          data: { ...content, site, _status: published ? 'published' : 'draft' } as never }))
        const latest = (await payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, sort: '-id', limit: 1, where: { parent: { equals: page } } })).docs[0]
        const version = String(latest.id)
        const hash = fingerprint(latest.version, pageFields, site)
        await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash, fingerprint_algorithm)
          VALUES ('pages', ${page}, ${version}, ${reader.id}, ${site}, ${hash}, ${fingerprintAlgorithm})`)
        return { version, hash, content: Object.fromEntries(pageFields.map(key => [key, Reflect.get(latest.version, key)])) }
      }
      const published = doc.published_version ? await write(contentOf(doc.published_version), true) : null
      const latest = doc.version_id !== doc.published_version ? await write(contentOf(doc.version_id), false) : published!
      // A review in progress belongs to the legacy version: the copy starts as a draft.
      const state = latest === published ? 'published' : 'draft'
      await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
        VALUES ('pages', ${page}, ${site}, ${latest.version}, ${reader.id}, ${state})
        ON CONFLICT (collection, document_id) DO UPDATE SET version_id = EXCLUDED.version_id, author_id = EXCLUDED.author_id, state = EXCLUDED.state`)
      copies.push({ doc, page, published,
        latest: { version: latest.version, content: latest.content } })
    }
  }
  // Pass 3, once every page resource exists: references, routes and the map.
  for (const { doc, page, published, latest } of copies) {
    const originalClaims = (await db.execute<{ pathname: string; state: string }>(sql`SELECT pathname, state FROM route_claims
      WHERE site_id = ${site} AND collection = ${doc.collection} AND document_id = ${doc.document_id} AND state IN ('reserved','published') ORDER BY pathname`)).rows
    const sourceEvents = (await db.execute<Row>(sql`SELECT id::text, action, version_id, actor_id, policy_id FROM editorial_events
      WHERE collection = ${doc.collection} AND document_id = ${doc.document_id} ORDER BY id`)).rows
    const provenance = { sourceState: doc.state, sourceVersion: doc.version_id, sourceAuthor: doc.author_id,
      sourcePublicationEvent: doc.source_event, sourceEvents, migrationActor: reader.id,
      decision: latest === published ? 'publication-transferred' : doc.state === 'draft' ? 'draft-copied' : 'new-working-revision-required',
      reason: latest === published ? 'Public v1 equivalence verified before atomic transfer; historical approval is not reassigned.'
        : `Collection, version identity, schema and fingerprint changed from ${doc.collection}@${doc.version_id} to pages@${latest.version}; source ${doc.state} evidence remains bound to the original revision, so the new working revision needs its own review.` }
    const profile = builtinProfiles[legacyProfile[doc.collection]]
    await saveReferences(req, validateContent(schema, latest.content, false, null, undefined, profile), 'pages', page, 'draft', latest.version)
    if (published) await saveReferences(req, validateContent(schema, published.content, false, null, undefined, profile), 'pages', page, 'published', published.version)
    await db.execute(sql`UPDATE route_claims SET collection = 'pages', document_id = ${page}
      WHERE site_id = ${site} AND collection = ${doc.collection} AND document_id = ${doc.document_id}
      AND (state = 'reserved' OR ${published !== null} AND state = 'published')`)
    if (published) {
      await db.execute(sql`INSERT INTO route_events (site_id, collection, document_id, version_id, old_pathname, pathname, actor_id, reviewer_id,
          publication_mode, content_hash, transferred_from_collection, transferred_from_document, transfer_source_event, transfer_run)
        VALUES (${site}, 'pages', ${page}, ${published.version}, ${doc.published_pathname}, ${doc.published_pathname}, ${reader.id}, NULL,
          'transfer', ${published.hash}, ${doc.collection}, ${doc.document_id}, ${doc.source_event}, ${runId})`)
      report.transferred++
    }
    await db.execute(sql`INSERT INTO legacy_content_map (site_id, legacy_collection, legacy_id, page_id, state, legacy_state, legacy_version,
        legacy_published_version, legacy_content_hash, legacy_pathname, page_version, page_draft_version, run_id, original_claims, provenance)
      VALUES (${site}, ${doc.collection}, ${doc.document_id}, ${page}, ${published ? 'transferred' : 'copied'}, ${doc.state}, ${doc.version_id},
        ${doc.published_version}, ${doc.published_hash}, ${doc.published_pathname}, ${published?.version ?? null},
        ${latest.version === published?.version ? null : latest.version}, ${runId}, ${JSON.stringify(originalClaims)}::jsonb, ${JSON.stringify(provenance)}::jsonb)
      ON CONFLICT (legacy_collection, legacy_id) DO UPDATE SET page_id = EXCLUDED.page_id, state = EXCLUDED.state, legacy_state = EXCLUDED.legacy_state,
        legacy_version = EXCLUDED.legacy_version, legacy_published_version = EXCLUDED.legacy_published_version,
        legacy_content_hash = EXCLUDED.legacy_content_hash, legacy_pathname = EXCLUDED.legacy_pathname, page_version = EXCLUDED.page_version,
        page_draft_version = EXCLUDED.page_draft_version, run_id = EXCLUDED.run_id, original_claims = EXCLUDED.original_claims,
        provenance = EXCLUDED.provenance, migrated_at = clock_timestamp(), rolled_back_at = NULL`)
    report.copied++
    await options.onDocument?.({ collection: doc.collection, id: doc.document_id, page })
  }
  const { rows: [trigger] } = await db.execute<{ enabled: string }>(sql`SELECT tgenabled AS enabled FROM pg_trigger
    WHERE tgrelid = 'editorial_revisions'::regclass AND tgname = 'illapa_editorial_revision_authority'`)
  if (trigger?.enabled !== 'O') throw new Error('Revision authority trigger must be enabled before commit')
}

/** Returns the routes of a site to the former owners and unfreezes it. Refuses
 * when a migrated page was republished or moved since (manual decision). */
export async function rollbackLegacyMigration(payload: Payload, siteId: string, options: MigrationActorOptions = {}): Promise<RunReport> {
  await assertOwner(payload)
  const site = await siteOf(payload, siteId)
  const actor = await migrationActor(payload.db.drizzle, site.id, options.actorId)
  const runId = randomUUID()
  const report: RunReport = { runId, siteId, actorId: actor.id, operation: 'rollback', phase: 'started', copied: 0, transferred: 0, skipped: 0 }
  await payload.db.pool.query(`INSERT INTO legacy_migration_runs (id, site_id, operation, phase, report)
    VALUES ($1, $2, 'rollback', 'started', $3::jsonb)`, [runId, site.id, JSON.stringify(report)])
  try {
    await transaction(payload, async (req, db) => {
      await lockAuthority(req)
      await migrationActor(db, site.id, actor.id)
      await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext('illapa-legacy-migration'), ${site.id})`)
      const rows = (await db.execute<MapRow>(sql`SELECT * FROM legacy_content_map WHERE site_id = ${site.id} AND state IN ('copied','transferred') ORDER BY legacy_collection, legacy_id`)).rows
      for (const row of rows) {
        const resource = (await db.execute<{ version_id: string; state: string }>(sql`SELECT version_id, state FROM editorial_resources
          WHERE collection = 'pages' AND document_id = ${row.page_id}`)).rows[0]
        const expectedVersion = row.page_draft_version ?? row.page_version
        const expectedState = row.page_draft_version ? 'draft' : 'published'
        if (!resource || resource.version_id !== expectedVersion || resource.state !== expectedState) {
          throw new LegacyMappingError(`pages #${row.page_id} advanced editorially after migration; rollback refused`)
        }
        const claims = (await db.execute<{ pathname: string; state: string }>(sql`SELECT pathname, state FROM route_claims
          WHERE site_id = ${site.id} AND collection = 'pages' AND document_id = ${row.page_id}
          AND state IN ('reserved','published') ORDER BY pathname`)).rows
        if (!sameClaims(claims, row.original_claims)) {
          throw new LegacyMappingError(`pages #${row.page_id} route ownership changed or its exact cutover claims are unavailable; rollback refused`)
        }
        if (row.state === 'transferred') {
          const { rows: [current] } = await db.execute<{ id: string; pathname: string; version_id: string; actor_id: number; reviewer_id: number | null; publication_mode: string }>(sql`
            SELECT e.id::text, c.pathname, e.version_id, e.actor_id, e.reviewer_id, e.publication_mode FROM route_claims c
            JOIN LATERAL (SELECT * FROM route_events WHERE site_id = c.site_id AND collection = 'pages' AND document_id = c.document_id ORDER BY id DESC LIMIT 1) e ON true
            WHERE c.site_id = ${site.id} AND c.collection = 'pages' AND c.document_id = ${row.page_id} AND c.state = 'published'`)
          if (current?.pathname !== row.legacy_pathname || current.version_id !== row.page_version) {
            throw new Error(`pages #${row.page_id} was republished after the migration; resolve it editorially before a rollback`)
          }
          await db.execute(sql`UPDATE route_claims SET collection = ${row.legacy_collection}, document_id = ${row.legacy_id}
            WHERE site_id = ${site.id} AND collection = 'pages' AND document_id = ${row.page_id} AND state = 'published'`)
          await db.execute(sql`INSERT INTO route_events (site_id, collection, document_id, version_id, old_pathname, pathname, actor_id, reviewer_id,
              publication_mode, content_hash, transferred_from_collection, transferred_from_document, transfer_source_event, transfer_run)
            VALUES (${site.id}, ${row.legacy_collection}, ${row.legacy_id}, ${row.legacy_published_version}, ${row.legacy_pathname}, ${row.legacy_pathname},
              ${actor.id}, NULL, 'transfer', ${row.legacy_content_hash}, 'pages', ${row.page_id}, ${current.id}, ${runId})`)
          report.transferred++
        }
        // Restore the exact reservations recorded at cutover, never infer them
        // from a snapshot or silently ignore a conflict with another owner.
        await db.execute(sql`UPDATE route_claims SET collection = ${row.legacy_collection}, document_id = ${row.legacy_id}
          WHERE site_id = ${site.id} AND collection = 'pages' AND document_id = ${row.page_id} AND state = 'reserved'`)
        const restored = (await db.execute<{ pathname: string; state: string }>(sql`SELECT pathname, state FROM route_claims
          WHERE site_id = ${site.id} AND collection = ${row.legacy_collection} AND document_id = ${row.legacy_id}
          AND state IN ('reserved','published') ORDER BY pathname`)).rows
        if (!sameClaims(restored, row.original_claims)) throw new LegacyMappingError('Exact legacy route ownership could not be restored')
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
