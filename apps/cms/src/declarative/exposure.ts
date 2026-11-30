/** TER-42 governed public exposure of one exact type version.
 *
 * Deny by default: a type version is private until a current governance
 * authority (a global administrator or the site's TER-44 policy delegate) who
 * did not author that version records `enable`. The latest decision per version
 * wins; every decision is an immutable, attributable row. Exposure never
 * publishes a record: only published revisions of an exposed version are read,
 * and only their attributes marked public.
 */
import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionBeforeOperationHook, type CollectionConfig, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { currentActor, lockAuthority, preauthenticate } from '../editorial/authority'
import { assertSameOrigin } from '../editorial/workspace'
import { definitionSlug, delegatedSites } from './guard'
import { DeclarativeError, onlyKeys, plainObject } from './schema'
import { attest } from '../operations/attestation'

export const exposureSlug = 'declarative-exposures'
export const exposureDecisions = ['enable', 'disable'] as const
export const reasonLimit = 500

const unavailable = () => new APIError('Editorial resource unavailable', 403)
const invalid = (message: string): never => { throw new DeclarativeError(message) }
const conflict = (message: string): never => { throw new APIError(message, 409) }
const absent = (value: unknown) => value === undefined || value === null
// Multi-line plain text: no other control characters, no unpaired surrogates.
const reasonForbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cs}]/u

export function parseReason(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > reasonLimit || reasonForbidden.test(value)) {
    invalid(`reason: text of 1 to ${reasonLimit} characters required`)
  }
  return value as string
}

async function memberOrDelegate(req: PayloadRequest): Promise<number[]> {
  if (!req.user || req.user.collection !== 'users') return []
  const { rows } = await req.payload.db.pool.query<{ site_id: number }>(`SELECT m.site_id FROM site_memberships m
    JOIN users u ON u.id = m.user_id WHERE u.id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`, [req.user.id])
  return [...new Set([...rows.map(row => row.site_id), ...await delegatedSites(req)])]
}

const read: Access = async ({ req }) => {
  if (await isAdministrator({ req })) return true
  const sites = await memberOrDelegate(req)
  return sites.length ? { site: { in: sites } } : false
}
const create: Access = async ({ req }) => await isAdministrator({ req }) || (await delegatedSites(req)).length > 0

async function prepareExposure(req: PayloadRequest, input: unknown) {
  const db = await lockAuthority(req)
  const actor = await currentActor(req)
  const raw = plainObject(input, 'data')
  onlyKeys(raw, ['id', 'definition', 'decision', 'reason', 'site', 'actor', 'createdAt', 'updatedAt'], 'data')
  if (!absent(raw.site) || !absent(raw.actor)) invalid('site and actor are assigned by the server')
  const definition = typeof raw.definition === 'string' && /^[1-9][0-9]{0,9}$/.test(raw.definition) ? Number(raw.definition) : raw.definition
  if (typeof definition !== 'number' || !Number.isInteger(definition) || definition < 1 || definition > 2147483647) invalid('definition: record identifier required')
  const decision = exposureDecisions.find(candidate => candidate === raw.decision) ?? invalid('decision: enable or disable required')
  const reason = parseReason(raw.reason)
  const { rows: [target] } = await db.execute<{ site_id: number; site_key: string; status: string; created_by: number }>(sql`
    SELECT d.site_id, s.site_id AS site_key, s.status::text AS status, d.created_by FROM declarative_definitions d
    JOIN sites s ON s.id = d.site_id WHERE d.id = ${definition as number} FOR SHARE OF s`)
  if (!target) throw unavailable()
  if (actor.role !== 'administrator') {
    const grant = await db.execute(sql`SELECT 1 FROM editorial_policy_managers WHERE user_id = ${actor.id} AND site_key = ${target.site_key}`)
    if (!grant.rows.length) throw unavailable()
  }
  // Four eyes: whoever designed the version, including its public markings,
  // cannot also be the one who exposes it.
  if (actor.id === target.created_by) throw new APIError('Independent governance decision required', 403)
  // Disabling stays available on archived sites so exposure can always be closed.
  if (decision === 'enable' && target.status === 'archived') conflict('Site lifecycle does not allow this action')
  const { rows: [latest] } = await db.execute<{ decision: string }>(sql`SELECT decision::text AS decision FROM declarative_exposures
    WHERE definition_id = ${definition as number} ORDER BY id DESC LIMIT 1`)
  if ((latest?.decision ?? 'disable') === decision) conflict('This exposure decision is already in effect')
  if (decision === 'enable') {
    const fields = await db.execute(sql`SELECT 1 FROM declarative_definitions_attributes WHERE _parent_id = ${definition as number} AND is_public LIMIT 1`)
    if (!fields.rows.length) conflict('The version has no field marked public')
  }
  await db.execute(sql`SELECT set_config('illapa.declarative_actor', ${String(actor.id)}, true)`)
  // The exposure row is the next decision this transaction writes.
  await attest(db, 'declarative_exposures', { definition_id: definition as number, site_id: target.site_id, actor_id: actor.id, decision, reason })
  return { definition, site: target.site_id, decision, reason, actor: actor.id }
}

const guard: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation === 'read' || operation === 'count' || operation === 'readDistinct') return { ...args, overrideAccess: false }
  if (operation !== 'create') throw new APIError('Exposure decisions are immutable; record a new decision', 403)
  if (Reflect.get(args, 'duplicateFromID') !== undefined) throw new APIError('Duplication is not allowed', 403)
  assertSameOrigin(req)
  await preauthenticate(req)
  try {
    return { ...args, data: await prepareExposure(req, Reflect.get(args, 'data')) }
  } catch (error) {
    if (error instanceof DeclarativeError) throw new APIError(error.message, 400)
    throw error
  }
}

const panel = '/admin/declarative'

export const DeclarativeExposures: CollectionConfig = {
  slug: exposureSlug,
  labels: { singular: 'Decisión de exposición', plural: 'Exposición pública declarativa' },
  admin: {
    defaultColumns: ['definition', 'decision', 'site', 'actor', 'createdAt'],
    description: 'Decisión gobernada e inmutable. Habilitar permite leer públicamente los registros publicados de esa versión exacta, solo en sus campos marcados como públicos. Retirar la cierra de inmediato. Quien creó la versión no puede decidir su exposición.',
  },
  access: { read, create, update: () => false, delete: () => false },
  disableDuplicate: true,
  graphQL: false,
  hooks: { beforeOperation: [guard] },
  fields: [
    { name: 'definition', label: 'Versión del tipo', type: 'relationship', relationTo: definitionSlug, required: true, index: true,
      admin: { components: { Field: `${panel}/ExposureFields#ExposureDefinitionField`, Cell: `${panel}/Cells#DefinitionCell` } } },
    { name: 'decision', label: 'Decisión', type: 'select', required: true,
      options: [{ label: 'Habilitar lectura pública', value: 'enable' }, { label: 'Retirar lectura pública', value: 'disable' }] },
    { name: 'reason', label: 'Motivo', type: 'textarea', required: true, maxLength: reasonLimit,
      admin: { description: 'Quedará en la auditoría. No incluya datos personales ni secretos.' } },
    { name: 'site', label: 'Sitio', type: 'relationship', relationTo: 'sites', index: true,
      admin: { readOnly: true, description: 'Lo asigna el servidor a partir de la versión.', components: { Cell: `${panel}/Cells#SiteCell` } } },
    { name: 'actor', label: 'Decidido por', type: 'relationship', relationTo: 'users',
      admin: { readOnly: true, description: 'Lo asigna el servidor.' } },
  ],
}
