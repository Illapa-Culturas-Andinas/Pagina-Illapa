import { sql } from '@payloadcms/db-postgres'
import type { CollectionConfig, PayloadRequest } from 'payload'

import { globalAccess, hasGlobalCapability, requireGlobalCapability } from '../access/permissions.ts'
import { transactionDB } from '../editorial/authority.ts'
import { attest } from '../operations/attestation.ts'

/** TER-34: activating a site exposes what is already published on it and
 * reverses an archival, so the database requires an application attestation
 * naming the site key and the acting administrator (none for trusted server
 * provisioning without a user). See illapa_attestation_guard. */
async function attestActivation(req: PayloadRequest, siteKey: unknown) {
  const db = await transactionDB(req)
  const actor = req.user?.collection === 'users' ? Number(req.user.id) : null
  await db.execute(sql`SELECT set_config('illapa.actor', ${actor === null ? '' : String(actor)}, true)`)
  await attest(db, 'sites', { site_key: typeof siteKey === 'string' ? siteKey : null, actor_id: actor })
}

const siteIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export const Sites: CollectionConfig = {
  slug: 'sites',
  labels: { singular: 'Sitio', plural: 'Sitios' },
  admin: { useAsTitle: 'name' },
  access: {
    read: async ({ req }) => await hasGlobalCapability(req, 'sites.manage') ||
      await hasGlobalCapability(req, 'memberships.manage') || await hasGlobalCapability(req, 'audit.read'),
    create: globalAccess('sites.manage'),
    update: globalAccess('sites.manage'),
    delete: globalAccess('sites.manage'),
  },
  hooks: {
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      if (req?.user) await requireGlobalCapability(req, 'sites.manage')
      if (operation === 'update' && data.siteId !== undefined && data.siteId !== originalDoc?.siteId) {
        throw new Error('siteId is immutable')
      }
      const status = data.status ?? (operation === 'create' ? 'draft' : originalDoc?.status)
      if (status === 'active' && (operation === 'create' || originalDoc?.status !== 'active')) {
        await attestActivation(req, operation === 'create' ? data.siteId : originalDoc?.siteId)
      }
      if (data.domains) {
        for (const domain of data.domains as Array<{ verificationStatus?: string }>) {
          if (domain.verificationStatus !== 'pending') {
            throw new Error('Domain verification is not available yet')
          }
        }
      }
      return data
    }],
    beforeDelete: [async ({ req }) => { if (req.user) await requireGlobalCapability(req, 'sites.manage') }],
  },
  fields: [
    { name: 'siteId', type: 'text', required: true, unique: true, index: true,
      validate: (value: unknown) => typeof value === 'string' && siteIdPattern.test(value) && value.length <= 64 || 'Use a lowercase, hyphenated site ID (max 64 characters)',
    },
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    { name: 'market', type: 'text', required: true, maxLength: 80,
      defaultValue: 'global',
      validate: (value: unknown) => value === 'global' || typeof value === 'string' && /^[A-Z]{2}(?:-[A-Z0-9]{2,3})?$/.test(value) || 'Use global or an explicit geographic market code such as PE',
    },
    { name: 'primaryLocale', type: 'select', required: true, options: ['en', 'es', 'pt'] },
    { name: 'status', type: 'select', required: true, defaultValue: 'draft', options: ['draft', 'active', 'archived'] },
    { name: 'domains', type: 'array', fields: [
      { name: 'hostname', type: 'text', required: true,
        validate: (value: unknown) => typeof value === 'string' && domainPattern.test(value) || 'Use a lowercase hostname without protocol or path',
      },
      { name: 'verificationStatus', type: 'select', required: true, defaultValue: 'pending', options: ['pending'] },
    ] },
  ],
}
