import type { CollectionConfig } from 'payload'

import { isAdministrator } from '../access/administrator.ts'

const siteIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export const Sites: CollectionConfig = {
  slug: 'sites',
  labels: { singular: 'Sitio', plural: 'Sitios' },
  admin: { useAsTitle: 'name' },
  access: {
    read: isAdministrator,
    create: isAdministrator,
    update: isAdministrator,
    delete: isAdministrator,
  },
  hooks: {
    beforeChange: [({ data, operation, originalDoc }) => {
      if (operation === 'update' && data.siteId !== undefined && data.siteId !== originalDoc?.siteId) {
        throw new Error('siteId is immutable')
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
