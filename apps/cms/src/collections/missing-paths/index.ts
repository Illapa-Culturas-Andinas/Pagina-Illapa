import type { CollectionConfig } from 'payload'
import { inMySites } from '../../shared/access.ts'
import { l } from '../../shared/i18n.ts'
import { siteField } from '../../shared/siteScope.ts'

/**
 * Direcciones que se pidieron a una web y no existen (error 404). Las anota la lectura pública
 * (record.ts) y se resuelven en «Resultados y SEO». `updatedAt` es la última vez que se pidió.
 */
export const MissingPaths: CollectionConfig = {
  slug: 'missing-paths',
  labels: {
    singular: l('Dirección que no existe', 'Missing address', 'Endereço que não existe'),
    plural: l('Direcciones que no existen', 'Missing addresses', 'Endereços que não existem'),
  },
  admin: { hidden: true },
  access: { read: inMySites, create: () => false, update: () => false, delete: inMySites },
  indexes: [{ fields: ['site', 'path'], unique: true }],
  fields: [
    siteField,
    { name: 'path', type: 'text', required: true },
    { name: 'hits', type: 'number', required: true, defaultValue: 1 },
  ],
}
