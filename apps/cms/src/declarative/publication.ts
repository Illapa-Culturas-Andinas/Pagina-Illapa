/** TER-42 editorial workflow for declarative records.
 *
 * Reuses, rather than duplicates, the TER-9/TER-44 machinery: the authority
 * guard and live role checks (`editorial/authority`), the state ledger
 * (`editorial_resources`), revision evidence (`editorial_revisions`), the event
 * log (`editorial_events`) and the submission policies (`editorial/policy`).
 * `editorialCommand` itself is not reused because it is bound to Payload native
 * versions; here the reviewed object is the immutable `declarative_events`
 * snapshot of one record revision, fingerprinted by `declarativeFingerprint`.
 */
import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, type CollectionAfterChangeHook, type PayloadRequest } from 'payload'
import { requireSiteCapability, siteScope, userHasSiteCapability } from '../access/permissions'
import { accessibleSites } from '../editorial/activeSite'
import { currentActor, lockAuthority, preauthenticate, requireEditorialIdentity, transactionDB } from '../editorial/authority'
import { checkPolicy, selectedPolicy } from '../editorial/policy'
import { assertSameOrigin } from '../editorial/workspace'
import { declarativeFingerprint } from './evidence'
import { availableActions, canStart, declarativeModel, isWorkflowAction, transitionCapability, type EditorialState, type WorkflowAction } from './lifecycle'
import { DeclarativeError, parseAttributes, parseValues, type Attribute } from './schema'
import { attest } from '../operations/attestation'

type DB = Awaited<ReturnType<typeof transactionDB>>
type Resource = { version_id: string; author_id: number; state: EditorialState }
type Snapshot = { site_id: number; actor_id: number; definition_id: number; revision: number; snapshot: unknown }

const unavailable = () => new APIError('Editorial resource unavailable', 403)
const conflict = (message: string): never => { throw new APIError(message, 409) }
const model = declarativeModel

function recordNumber(value: unknown): number | undefined {
  const id = typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value) ? Number(value) : value
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 2147483647 ? id : undefined
}

type AttributeRow = { key: string; label: string; type: string; required: boolean; max_length: string | null; min: string | null; max: string | null; options: string | null; is_public: boolean }
const numeric = (value: string | null) => value === null ? null : Number(value)

/** Stored fields of one sealed definition version, re-checked against the closed contract. */
export async function definitionAttributes(db: Pick<DB, 'execute'>, definition: number): Promise<Attribute[]> {
  const { rows } = await db.execute<AttributeRow>(sql`SELECT key, label, type::text AS type, required, max_length::text AS max_length,
    min::text AS min, max::text AS max, options, is_public FROM declarative_definitions_attributes WHERE _parent_id = ${definition} ORDER BY _order`)
  return parseAttributes(rows.map(row => ({ key: row.key, label: row.label, type: row.type, required: row.required,
    maxLength: numeric(row.max_length), min: numeric(row.min), max: numeric(row.max), options: row.options, isPublic: row.is_public })))
}

async function snapshotOf(db: DB, entry: number, revision: number) {
  const { rows: [row] } = await db.execute<Snapshot>(sql`SELECT site_id, actor_id, definition_id, revision, snapshot FROM declarative_events
    WHERE collection = ${model} AND document_id = ${entry} AND revision = ${revision}`)
  return row
}

/** afterChange: every saved revision becomes reviewable evidence and resets the
 * working state to draft, retiring earlier approvals exactly as a TER-9 edit.
 * Runs inside the write transaction after the audit trigger stored the snapshot.
 */
export const recordRevision: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  const db = await transactionDB(req)
  const entry = recordNumber(doc.id)
  const revision = recordNumber(doc.revision)
  const event = entry && revision ? await snapshotOf(db, entry, revision) : undefined
  if (!entry || !revision || !event) throw new APIError('Declarative revision evidence missing', 500)
  const hash = declarativeFingerprint({ site: event.site_id, entry, revision, definition: event.definition_id, values: event.snapshot })
  const id = String(entry), version = String(revision)
  await attest(db, 'editorial_revisions', { collection: model, document_id: id, version_id: version, author_id: event.actor_id, site_id: event.site_id, content_hash: hash })
  await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
    VALUES (${model}, ${id}, ${version}, ${event.actor_id}, ${event.site_id}, ${hash})`)
  await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
    VALUES (${model}, ${id}, ${event.site_id}, ${version}, ${event.actor_id}, 'draft')
    ON CONFLICT (collection, document_id) DO UPDATE SET version_id = EXCLUDED.version_id, author_id = EXCLUDED.author_id, state = 'draft'`)
  const action = operation === 'create' ? 'create' : 'edit'
  await attest(db, 'editorial_events', { collection: model, document_id: id, version_id: version, actor_id: event.actor_id, action,
    policy_id: null, previous_slug: null, next_slug: null, site_id: event.site_id, publication_mode: null })
  await db.execute(sql`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action)
    VALUES (${model}, ${id}, ${version}, ${event.actor_id}, ${action})`)
  return doc
}

/** Latest lifecycle decision that affects public reading. */
async function publicationOf(db: Pick<DB, 'execute'>, entry: number) {
  const { rows: [row] } = await db.execute<{ action: 'publish' | 'withdraw' | 'archive'; version_id: string; occurred_at: string }>(sql`
    SELECT action, version_id, occurred_at FROM editorial_events WHERE collection = ${model} AND document_id = ${String(entry)}
    AND action IN ('publish', 'withdraw', 'archive') ORDER BY id DESC LIMIT 1`)
  return row
}

export async function isArchivedEntry(db: Pick<DB, 'execute'>, entry: number) {
  const { rows } = await db.execute(sql`SELECT 1 FROM editorial_events WHERE collection = ${model}
    AND document_id = ${String(entry)} AND action = 'archive' LIMIT 1`)
  return rows.length > 0
}

/** Everyone who ever wrote a revision of this record, from its immutable audit
 * (including revisions older than the workflow). None of them may review it:
 * content of an earlier revision can survive into the one under review. */
async function authorsOf(db: Pick<DB, 'execute'>, entry: number) {
  const { rows } = await db.execute<{ actor_id: number }>(sql`SELECT DISTINCT actor_id FROM declarative_events
    WHERE collection = ${model} AND document_id = ${entry}`)
  return rows.map(row => row.actor_id)
}

function parseCommand(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new APIError('Object required', 400)
  const command = input as Record<string, unknown>
  if (Object.keys(command).some(key => !['action', 'id', 'expectedRevision'].includes(key))) throw new APIError('Unknown command field', 400)
  if (!isWorkflowAction(command.action)) throw new APIError('Unknown workflow action', 400)
  const id = recordNumber(command.id)
  const expected = command.expectedRevision
  if (!id || typeof expected !== 'number' || !Number.isInteger(expected) || expected < 1) throw new APIError('Record and expected revision required', 400)
  return { action: command.action, id, expected }
}

export type WorkflowResult = { id: number; revision: number; state: EditorialState; published: boolean; archived: boolean }

/** The single entry point for declarative workflow transitions, for REST and
 * trusted server code. It owns a fresh transaction, like `editorialCommand`.
 * Local API: `declarativeCommand(await createLocalReq({ user }, payload), input)`.
 */
export async function declarativeCommand(incoming: PayloadRequest, input: unknown): Promise<WorkflowResult> {
  await preauthenticate(incoming)
  if (incoming.transactionID) throw new APIError('Workflow command owns its transaction', 400)
  const { action, id, expected } = parseCommand(input)
  const payload = incoming.payload
  const req = await createLocalReq({ user: incoming.user ?? undefined, req: { headers: incoming.headers } }, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (transactionID == null) throw new APIError('Transactions required', 503)
  req.transactionID = transactionID
  try {
    const db = await lockAuthority(req)
    await currentActor(req)
    const { rows: [entry] } = await db.execute<{ site_id: number; revision: number }>(sql`
      SELECT site_id, revision::integer AS revision FROM declarative_entries WHERE id = ${id} FOR UPDATE`)
    if (!entry) throw unavailable()
    const site = entry.site_id
    // Authority first: lifecycle and state errors are only shown to the right role.
    const actor = await requireSiteCapability(req, site, transitionCapability[action])
    const { rows: [lifecycle] } = await db.execute<{ status: string }>(sql`SELECT status::text AS status FROM sites WHERE id = ${site} FOR SHARE`)
    if (!lifecycle) throw unavailable()
    if (lifecycle.status === 'archived' || action === 'publish' && lifecycle.status !== 'active') {
      conflict('Site lifecycle does not allow this editorial action')
    }
    if (await isArchivedEntry(db, id)) conflict('Archived records are frozen')
    const { rows: [resource] } = await db.execute<Resource>(sql`SELECT version_id, author_id, state FROM editorial_resources
      WHERE collection = ${model} AND document_id = ${String(id)} FOR UPDATE`)
    if (!resource) conflict('Editorial evidence missing')
    if (expected !== entry.revision || resource.version_id !== String(entry.revision)) conflict('Stale revision')
    // Evidence: the reviewed object is the immutable snapshot of that revision,
    // and its fingerprint must still match the one stored when it was written.
    const snapshot = await snapshotOf(db, id, entry.revision)
    const { rows: [proof] } = await db.execute<{ content_hash: string }>(sql`SELECT content_hash FROM editorial_revisions
      WHERE collection = ${model} AND document_id = ${String(id)} AND version_id = ${resource.version_id} AND site_id = ${site}`)
    if (!snapshot || snapshot.site_id !== site || !proof || proof.content_hash !== declarativeFingerprint({ site, entry: id,
      revision: entry.revision, definition: snapshot.definition_id, values: snapshot.snapshot })) conflict('Native revision changed')
    try { parseValues(await definitionAttributes(db, snapshot.definition_id), snapshot.snapshot) }
    catch (error) { if (error instanceof DeclarativeError) conflict('Stored values no longer satisfy their type'); throw error }

    const version = resource.version_id
    const publication = await publicationOf(db, id)
    const live = publication?.action === 'publish'
    let next: EditorialState = resource.state
    let eventVersion = version
    let policy: number | null = null
    if (action !== 'withdraw' && action !== 'archive' && !canStart(action, resource.state)) conflict('Workflow state does not allow this action')
    switch (action as WorkflowAction) {
      case 'submit':
        policy = await selectedPolicy(req, site, model)
        next = 'in-review'
        break
      case 'approve':
      case 'reject':
        if ((await authorsOf(db, id)).includes(actor)) throw new APIError('Author cannot review their own version', 403)
        next = action === 'approve' ? await checkPolicy(req, model, site, String(id), version, 'approve', actor, resource.author_id) as EditorialState : 'rejected'
        break
      case 'return':
        next = 'draft'
        break
      case 'publish': {
        await checkPolicy(req, model, site, String(id), version, 'publish', actor, resource.author_id)
        // TER-44 independent publisher, with the TER-42 rule that every author of the
        // record counts: content of an earlier revision can survive into this one.
        const { rows: [round] } = await db.execute<{ independent: boolean }>(sql`SELECT p.independent_publisher AS independent FROM
          (SELECT policy_id FROM editorial_events WHERE collection = ${model} AND document_id = ${String(id)} AND version_id = ${version}
            AND action = 'submit' ORDER BY id DESC LIMIT 1) s JOIN editorial_policies p ON p.id = s.policy_id`)
        if (round?.independent && (await authorsOf(db, id)).includes(actor)) throw new APIError('Independent publisher required', 403)
        const { rows: [decision] } = await db.execute<{ action: string; actor_id: number }>(sql`SELECT action, actor_id FROM editorial_events
          WHERE collection = ${model} AND document_id = ${String(id)} AND version_id = ${version} ORDER BY id DESC LIMIT 1`)
        if (decision?.action !== 'approve') conflict('Current approval required')
        if (!await userHasSiteCapability(db, decision.actor_id, site, 'pages.approve')) conflict('Approving reviewer authority was revoked')
        next = 'published'
        break
      }
      case 'withdraw':
        if (!live) conflict('No public publication to withdraw')
        eventVersion = publication.version_id
        if (resource.state === 'published') next = 'draft'
        break
      case 'archive':
        break
    }
    if (next !== resource.state) {
      await db.execute(sql`UPDATE editorial_resources SET state = ${next} WHERE collection = ${model} AND document_id = ${String(id)}`)
    }
    const publicationMode = action === 'publish' ? 'reviewed' : null
    await attest(db, 'editorial_events', { collection: model, document_id: String(id), version_id: eventVersion, actor_id: actor, action,
      policy_id: policy, previous_slug: null, next_slug: null, site_id: site, publication_mode: publicationMode })
    await db.execute(sql`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action, policy_id, publication_mode)
      VALUES (${model}, ${String(id)}, ${eventVersion}, ${actor}, ${action}, ${policy}, ${publicationMode})`)
    await payload.db.commitTransaction(transactionID)
    return { id, revision: entry.revision, state: next, archived: action === 'archive',
      published: action === 'publish' || live && action !== 'withdraw' && action !== 'archive' }
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}

const privateHeaders = { 'Cache-Control': 'private, no-store' }

export async function workflowCommandEndpoint(req: PayloadRequest): Promise<Response> {
  requireEditorialIdentity(req)
  assertSameOrigin(req)
  let input: unknown
  try { input = await req.json?.() } catch { throw new APIError('Object required', 400) }
  return Response.json(await declarativeCommand(req, input), { headers: privateHeaders })
}

/** Read-only workflow state of one record for its site members. Grants
 * nothing; actions are advisory and re-checked by the command. */
export async function workflowStatusEndpoint(req: PayloadRequest): Promise<Response> {
  assertSameOrigin(req)
  await preauthenticate(req)
  const user = requireEditorialIdentity(req)
  const id = recordNumber(new URL(req.url ?? '', 'http://local').searchParams.get('id'))
  if (!id) throw new APIError('Record identifier required', 400)
  const pool = req.payload.db.pool
  const { rows: [entry] } = await pool.query<{ site_id: number; site_key: string; site_status: string; definition_id: number; revision: number }>(`
    SELECT e.site_id, s.site_id AS site_key, s.status::text AS site_status, e.definition_id, e.revision::integer AS revision
    FROM declarative_entries e JOIN sites s ON s.id = e.site_id WHERE e.id = $1`, [id])
  if (!entry || !(await siteScope(req, 'pages.read', true)).some(site => site.id === entry.site_id)) throw unavailable()
  const authority = (await accessibleSites(req, true)).find(site => site.id === entry.site_id)
  if (!authority) throw unavailable()
  const { roles, capabilities } = authority
  // Advisory reads outside any transaction; the command re-reads under its lock.
  const reader = req.payload.db.drizzle
  const { rows: [resource] } = await pool.query<Resource>(`SELECT version_id, author_id, state FROM editorial_resources
    WHERE collection = $1 AND document_id = $2`, [model, String(id)])
  const publication = await publicationOf(reader, id)
  const archived = await isArchivedEntry(reader, id)
  const authors = await authorsOf(reader, id)
  const exposureOf = async (definition: number) => {
    const { rows: [decision] } = await pool.query<{ decision: string }>(`SELECT decision::text AS decision FROM declarative_exposures
      WHERE definition_id = $1 ORDER BY id DESC LIMIT 1`, [definition])
    const fields = (await definitionAttributes(reader, definition)).filter(attribute => attribute.isPublic).map(attribute => attribute.key)
    return { definition, enabled: decision?.decision === 'enable', publicFields: fields }
  }
  const live = publication?.action === 'publish'
  const publishedDefinition = live ? (await pool.query<{ definition_id: number }>(`SELECT definition_id FROM declarative_events
    WHERE collection = $1 AND document_id = $2 AND revision = $3`, [model, id, Number(publication.version_id)])).rows[0]?.definition_id : undefined
  const history = await pool.query(`SELECT e.action, e.actor_id AS actor, e.version_id AS revision, e.occurred_at AS "occurredAt",
      p.revision::integer AS "policyRevision", p.reviewers::integer AS "requiredReviewers"
    FROM editorial_events e LEFT JOIN editorial_policies p ON p.id = e.policy_id
    WHERE e.collection = $1 AND e.document_id = $2 ORDER BY e.id DESC LIMIT 50`, [model, String(id)])
  const state = resource?.state ?? 'draft'
  const allowlisted = (process.env.PUBLIC_READ_SITE_IDS ?? '').split(',').map(value => value.trim()).includes(entry.site_key)
  const exposure = await exposureOf(entry.definition_id)
  const publishedExposure = publishedDefinition ? await exposureOf(publishedDefinition) : undefined
  return Response.json({
    id, revision: entry.revision, state, archived, roles, self: user, authoredByYou: authors.includes(user),
    site: { status: entry.site_status, allowlisted },
    publication: live ? { revision: Number(publication.version_id), occurredAt: publication.occurred_at } : null,
    exposure, publishedExposure: publishedExposure ?? null,
    visible: Boolean(live && publishedExposure?.enabled && publishedExposure.publicFields.length && entry.site_status === 'active' && allowlisted),
    actions: resource ? availableActions({ state, capabilities, archived, published: live, authored: authors.includes(user), siteStatus: entry.site_status }) : [],
    history: history.rows,
  }, { headers: privateHeaders })
}
