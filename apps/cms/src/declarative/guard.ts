import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionBeforeOperationHook, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { currentActor, lockAuthority, preauthenticate, requireRole } from '../editorial/authority'
import { assertSameOrigin } from '../editorial/workspace'
import { isArchivedEntry } from './publication'
import { DeclarativeError, limits, onlyKeys, parseAttributes, parseDefinitionKey, parseValues, plainObject, type Attribute } from './schema'

export const definitionSlug = 'declarative-definitions'
export const entrySlug = 'declarative-entries'

// Same message as the editorial guard: missing and foreign resources are indistinguishable.
const unavailable = () => new APIError('Editorial resource unavailable', 403)
const invalid = (message: string): never => { throw new APIError(message, 400) }
const conflict = (message: string): never => { throw new APIError(message, 409) }
const absent = (value: unknown) => value === undefined || value === null

function identifier(value: unknown, path: string): number {
  const id = typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value) ? Number(value) : value
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 2147483647) invalid(`${path}: record identifier required`)
  return id as number
}

/** Live memberships, re-read on every call; `role` narrows to one grant. */
async function memberSites(req: PayloadRequest, role?: 'editor'): Promise<number[]> {
  if (!req.user || req.user.collection !== 'users') return []
  const result = await req.payload.db.pool.query<{ site_id: number }>(`SELECT DISTINCT m.site_id FROM site_memberships m
    JOIN users u ON u.id = m.user_id WHERE u.id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
    AND ($2::text IS NULL OR m.role::text = $2)`, [req.user.id, role ?? null])
  return result.rows.map(row => row.site_id)
}
const within = (sites: number[]) => sites.length ? { site: { in: sites } } : false

/** Sites whose policies, and therefore type exposure, this user governs (TER-44). */
export async function delegatedSites(req: PayloadRequest): Promise<number[]> {
  if (!req.user || req.user.collection !== 'users') return []
  const { rows } = await req.payload.db.pool.query<{ id: number }>(`SELECT s.id FROM editorial_policy_managers m
    JOIN sites s ON s.site_id = m.site_key WHERE m.user_id = $1`, [req.user.id])
  return rows.map(row => row.id)
}

/** Administrators manage the type catalogue; members and policy delegates see
 * their own sites' types (never values). */
export const readDefinitions: Access = async ({ req }) => await isAdministrator({ req }) ||
  within([...new Set([...await memberSites(req), ...await delegatedSites(req)])])
/** Entry values are private to site members. Global administration grants nothing. */
export const readEntries: Access = async ({ req }) => within(await memberSites(req))
export const createEntries: Access = async ({ req }) => (await memberSites(req, 'editor')).length > 0
export const updateEntries: Access = async ({ req }) => within(await memberSites(req, 'editor'))

async function openSite(req: PayloadRequest, site: number) {
  const db = await lockAuthority(req)
  // Shared row lock through commit, as in the editorial workflow.
  const result = await db.execute<{ status: string }>(sql`SELECT status FROM sites WHERE id = ${site} FOR SHARE`)
  if (!result.rows[0]) throw unavailable()
  if (result.rows[0].status === 'archived') conflict('Site lifecycle does not allow this action')
}

/** The database triggers re-check this transaction-local actor. */
async function attest(req: PayloadRequest, actor: number) {
  const db = await lockAuthority(req)
  await db.execute(sql`SELECT set_config('illapa.declarative_actor', ${String(actor)}, true)`)
}

async function prepareDefinition(req: PayloadRequest, input: unknown) {
  const db = await lockAuthority(req)
  const actor = await currentActor(req)
  if (actor.role !== 'administrator') throw new APIError('Current administrator required', 403)
  const raw = plainObject(input, 'data')
  onlyKeys(raw, ['id', 'site', 'key', 'version', 'label', 'attributes', 'createdAt', 'updatedAt'], 'data')
  const site = identifier(raw.site, 'site')
  const key = parseDefinitionKey(raw.key)
  const label = typeof raw.label === 'string' && raw.label.trim() && raw.label.length <= limits.label && !/[\u0000-\u001f\u007f-\u009f\p{Cs}]/u.test(raw.label)
    ? raw.label : invalid(`label: single-line text of 1 to ${limits.label} characters required`)
  const attributes = parseAttributes(raw.attributes)
  await openSite(req, site)
  const latest = await db.execute<{ version: number }>(sql`SELECT COALESCE(max(version), 0)::integer AS version
    FROM declarative_definitions WHERE site_id = ${site} AND key = ${key}`)
  const next = (latest.rows[0]?.version ?? 0) + 1
  if (next > limits.versions) conflict('Definition version limit reached')
  // The author states the version being created: a stale panel form cannot
  // silently supersede a version it never saw.
  if (raw.version !== next) conflict(`Stale or missing version: the next version of this type is ${next}`)
  await attest(req, actor.id)
  return { site, key, version: next, label, attributes }
}

async function definitionFor(req: PayloadRequest, id: number) {
  const doc = await req.payload.findByID({ collection: definitionSlug, id, req, depth: 0, overrideAccess: false, disableErrors: true })
  if (!doc) throw unavailable()
  return doc
}

async function prepareEntry(req: PayloadRequest, input: unknown, id: unknown) {
  const db = await lockAuthority(req)
  await currentActor(req)
  const raw = plainObject(input, 'data')
  let current: { site_id: number; definition_id: number; revision: number } | undefined
  if (id !== undefined) {
    if (!/^[1-9][0-9]{0,9}$/.test(String(id)) || Number(id) > 2147483647) throw unavailable()
    const found = await db.execute<{ site_id: number; definition_id: number; revision: number }>(sql`
      SELECT site_id, definition_id, revision::integer AS revision FROM declarative_entries WHERE id = ${Number(id)} FOR UPDATE`)
    current = found.rows[0]
    if (!current) throw unavailable()
    await requireRole(req, current.site_id, 'editor')
    if (await isArchivedEntry(db, Number(id))) conflict('Archived records are frozen')
  }
  const definitionId = current && absent(raw.definition) ? current.definition_id : identifier(raw.definition, 'definition')
  // Resolve the site before reading the definition document, so a foreign type
  // and a missing type fail identically.
  const owner = await db.execute<{ site_id: number; key: string; version: number }>(sql`
    SELECT site_id, key, version::integer AS version FROM declarative_definitions WHERE id = ${definitionId}`)
  const target = owner.rows[0]
  if (!target || current && target.site_id !== current.site_id) throw unavailable()
  const actor = await requireRole(req, target.site_id, 'editor')
  onlyKeys(raw, ['id', 'site', 'definition', 'revision', 'values', 'createdAt', 'updatedAt'], 'data')
  const site = target.site_id
  if (!absent(raw.site) && identifier(raw.site, 'site') !== site) invalid('site: must match the definition')
  await openSite(req, site)
  if (!current) {
    if (!absent(raw.revision)) invalid('revision: assigned by the server')
  } else if (raw.revision !== current.revision) {
    conflict('Stale or missing revision')
  }
  if (current?.definition_id !== definitionId) {
    if (current) {
      const previous = await db.execute<{ key: string; version: number }>(sql`
        SELECT key, version::integer AS version FROM declarative_definitions WHERE id = ${current.definition_id}`)
      if (previous.rows[0]?.key !== target.key || previous.rows[0].version >= target.version) {
        conflict('An entry can only move to a newer version of the same type')
      }
    }
    const newer = await db.execute(sql`SELECT 1 FROM declarative_definitions
      WHERE site_id = ${site} AND key = ${target.key} AND version > ${target.version} LIMIT 1`)
    if (newer.rows.length) conflict('Use the latest version of this type')
  }
  const definition = await definitionFor(req, definitionId)
  const values = parseValues(definition.attributes as unknown as Attribute[], raw.values)
  await attest(req, actor)
  return { site, definition: definitionId, revision: (current?.revision ?? 0) + 1, values }
}

/** The single mutation gate. It runs for REST, the admin panel and Local API,
 * including `overrideAccess: true`, and validates the raw input before Payload
 * can drop unknown properties or backfill omitted ones from the stored record.
 */
export function guard(kind: 'definition' | 'entry'): CollectionBeforeOperationHook {
  return async ({ args, operation, req }) => {
    // Private by default, including server callers that forget overrideAccess.
    if (operation === 'read' || operation === 'count' || operation === 'readDistinct') return { ...args, overrideAccess: false }
    if (operation !== 'create' && operation !== 'update') throw new APIError('Declarative records cannot be removed or restored', 403)
    const id: unknown = Reflect.get(args, 'id')
    if (operation === 'update') {
      if (kind === 'definition') throw new APIError('Definition versions are immutable; create the next version', 403)
      if (id === undefined || id === null) throw new APIError('Bulk updates are not allowed', 403)
    }
    if (Reflect.get(args, 'duplicateFromID') !== undefined) throw new APIError('Duplication is not allowed', 403)
    assertSameOrigin(req)
    await preauthenticate(req)
    try {
      const data: unknown = Reflect.get(args, 'data')
      const prepared = kind === 'definition' ? await prepareDefinition(req, data)
        : await prepareEntry(req, data, operation === 'update' ? id : undefined)
      return { ...args, data: prepared }
    } catch (error) {
      if (error instanceof DeclarativeError) throw new APIError(error.message, 400)
      throw error
    }
  }
}
