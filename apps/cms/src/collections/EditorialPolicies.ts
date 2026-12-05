import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionBeforeOperationHook, type CollectionConfig, type Field, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { currentActor, lockAuthority } from '../editorial/authority'
import { editorialTypes } from './content/fields'
import { assertSameOrigin } from '../editorial/workspace'

function guard(fields: string[]): CollectionBeforeOperationHook {
  return ({ req, args, operation }) => {
    if (['read', 'count', 'readDistinct'].includes(operation)) return { ...args, overrideAccess: false }
    if (operation !== 'create') throw new APIError('Governance records are immutable', 403)
    assertSameOrigin(req)
    const data = Reflect.get(args, 'data')
    if (!data || Object.keys(data).some(key => !fields.includes(key)) || Reflect.get(args, 'duplicateFromID') != null) {
      throw new APIError('Unsupported governance input', 400)
    }
    return { ...args, overrideAccess: false }
  }
}

const deny = () => false
const integer = (maximum: number) => (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maximum || `Indique un entero de 1 a ${maximum}.`

async function siteStatus(db: Awaited<ReturnType<typeof lockAuthority>>, siteKey: unknown) {
  const { rows: [site] } = await db.execute<{ status: string }>(sql`SELECT status::text AS status FROM sites WHERE site_id=${String(siteKey)}`)
  if (!site) throw new APIError('Unknown Site ID', 400)
  return site.status
}
const siteField: Field = { name: 'siteKey', type: 'text', required: true, label: 'Site ID' }
const actorField: Field = { name: 'actor', type: 'number', admin: { readOnly: true } }

async function delegatedSites(req: PayloadRequest): Promise<string[]> {
  if (req.user?.collection !== 'users') return []
  const { rows } = await req.payload.db.pool.query<{ site_key: string }>(
    'SELECT site_key FROM editorial_policy_managers WHERE user_id=$1', [req.user.id])
  return rows.map(row => row.site_key)
}

const read: Access = async ({ req }) => {
  if (await isAdministrator({ req })) return true
  const sites = await delegatedSites(req)
  return sites.length ? { siteKey: { in: sites } } : false
}

export const PolicyDelegations: CollectionConfig = {
  slug: 'policy-delegations', labels: { singular: 'Delegación de políticas', plural: 'Delegaciones de políticas' }, disableDuplicate: true, graphQL: false,
  admin: { defaultColumns: ['siteKey', 'user', 'decision', 'actor', 'createdAt'] },
  access: { read: isAdministrator, create: isAdministrator, update: deny, delete: deny },
  hooks: {
    beforeOperation: [guard(['user', 'decision', 'siteKey'])],
    beforeChange: [async ({ req, data }) => {
      const db = await lockAuthority(req)
      const actor = await currentActor(req)
      if (actor.role !== 'administrator' || actor.id === Number(data.user)) throw new APIError('Independent administrator required', 403)
      // Revocation stays available on archived sites.
      if (await siteStatus(db, data.siteKey) === 'archived' && data.decision === 'grant') throw new APIError('Archived site', 409)
      return { ...data, actor: actor.id }
    }],
  },
  fields: [siteField, { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'decision', type: 'select', required: true, options: ['grant', 'revoke'] }, actorField],
}

export const EditorialPolicies: CollectionConfig = {
  slug: 'editorial-policies', labels: { singular: 'Política editorial', plural: 'Políticas editoriales' }, disableDuplicate: true, graphQL: false,
  admin: { defaultColumns: ['siteKey', 'model', 'revision', 'reviewers', 'actor'] },
  access: { read, create: async ({ req }) => await isAdministrator({ req }) || (await delegatedSites(req)).length > 0,
    update: deny, delete: deny },
  indexes: [{ fields: ['siteKey', 'model', 'revision'], unique: true }],
  hooks: {
    beforeOperation: [guard(['siteKey', 'model', 'reviewers', 'revision', 'independentPublisher', 'extraReviewerRole', 'reviewOnly'])],
    beforeChange: [async ({ req, data }) => {
      const db = await lockAuthority(req)
      const actor = await currentActor(req)
      if (actor.role !== 'administrator') {
        const grant = await db.execute(sql`SELECT 1 FROM editorial_policy_managers WHERE site_key=${data.siteKey} AND user_id=${actor.id}`)
        if (!grant.rows.length) throw new APIError('Policy authority required', 403)
      }
      if (await siteStatus(db, data.siteKey) === 'archived') throw new APIError('Archived site', 409)
      const latest = await db.execute<{ revision: number }>(sql`SELECT revision FROM editorial_policies WHERE site_key=${data.siteKey}
        AND model=${data.model} ORDER BY revision DESC LIMIT 1`)
      if (data.revision !== Number(latest.rows[0]?.revision ?? 0) + 1) throw new APIError('Next consecutive policy version required', 409)
      return { ...data, actor: actor.id }
    }],
  },
  fields: [siteField, { name: 'model', type: 'select', required: true, options: [...editorialTypes, 'site-settings', 'declarative-entries'] },
    { name: 'revision', type: 'number', required: true, min: 1, validate: integer(2147483647) },
    { name: 'reviewers', type: 'number', required: true, min: 1, max: 8, defaultValue: 1, validate: integer(8) },
    { name: 'extraReviewerRole', type: 'select', options: ['editor', 'publisher'], label: 'Additional role required to approve' },
    { name: 'reviewOnly', type: 'checkbox', defaultValue: false, label: 'Disable publication for this submission' },
    { name: 'independentPublisher', type: 'checkbox', defaultValue: false, label: 'Require publisher distinct from author and reviewers' }, actorField],
}
