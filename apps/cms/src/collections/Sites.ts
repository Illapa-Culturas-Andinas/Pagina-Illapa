import { sql } from '@payloadcms/db-postgres'
import type { CollectionConfig, PayloadRequest } from 'payload'

import { globalAccess, hasGlobalCapability, requireGlobalCapability } from '../access/permissions.ts'
import { transactionDB } from '../editorial/authority.ts'
import { attest } from '../operations/attestation.ts'
import { frontendBasePathMaxLength } from '../../../../packages/contracts/frontend-identity-v1.ts'
import { frontendUrlMaxLength, normalizeFrontendOrigin } from '../operations/frontendIdentity.ts'
import { guardFrontendUrl, verifyFrontendUrl } from './sites/frontendUrl.ts'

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
  labels: { singular: 'Sitio', plural: 'Sitios y mercados' },
  // El identificador es único e inmutable y la URL del frontend se comprueba por sitio: una copia no tiene sentido.
  disableDuplicate: true,
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'siteId', 'primaryLocale', 'market', 'status'],
    description: 'Identifique cada sitio por su clave estable, idioma principal, mercado y estado.' },
  access: {
    read: async ({ req }) => await hasGlobalCapability(req, 'sites.manage') ||
      await hasGlobalCapability(req, 'memberships.manage') || await hasGlobalCapability(req, 'audit.read'),
    create: globalAccess('sites.manage'),
    update: globalAccess('sites.manage'),
    delete: globalAccess('sites.manage'),
  },
  hooks: {
    // HU-00: la web se consulta antes de que la operación bloquee la autoridad.
    beforeOperation: [verifyFrontendUrl],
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
    },
    // HU-00: va después, porque el hook anterior deja `illapa.actor` sin atestiguar.
    guardFrontendUrl],
    beforeDelete: [async ({ req }) => { if (req.user) await requireGlobalCapability(req, 'sites.manage') }],
  },
  fields: [
    { name: 'siteId', label: 'Identificador del sitio', type: 'text', required: true, unique: true, index: true,
      validate: (value: unknown) => typeof value === 'string' && siteIdPattern.test(value) && value.length <= 64 || 'Use un identificador en minúsculas separado por guiones (máximo 64 caracteres).',
    },
    { name: 'name', label: 'Nombre administrativo', type: 'text', required: true, maxLength: 120 },
    { name: 'market', label: 'Mercado', type: 'text', required: true, maxLength: 80,
      defaultValue: 'global',
      validate: (value: unknown) => value === 'global' || typeof value === 'string' && /^[A-Z]{2}(?:-[A-Z0-9]{2,3})?$/.test(value) || 'Use global o un código de mercado geográfico como PE.',
    },
    { name: 'primaryLocale', label: 'Idioma principal', type: 'select', required: true, options: [
      { label: 'Inglés', value: 'en' }, { label: 'Español', value: 'es' }, { label: 'Portugués', value: 'pt' },
    ] },
    { name: 'status', label: 'Estado del sitio', type: 'select', required: true, defaultValue: 'draft', options: [
      { label: 'Borrador', value: 'draft' }, { label: 'Activo', value: 'active' }, { label: 'Archivado', value: 'archived' },
    ] },
    // HU-00 (RF-03): dónde está desplegada la web del sitio. Dato distinto de los
    // dominios públicos de SEO. Solo el origen; la ruta base la declara el frontend.
    { name: 'frontendUrl', label: 'URL del frontend', type: 'text', maxLength: frontendUrlMaxLength,
      admin: { description: 'Origen donde está desplegada la web de este sitio, por ejemplo https://www.ejemplo.com o http://localhost:3000. Al guardar, el CMS comprueba que esa web responde y que declara servir este sitio. No configura dominios, DNS ni redirecciones.' },
      validate: (value: unknown) => {
        if (value === null || value === undefined || value === '') return true
        const result = normalizeFrontendOrigin(value)
        return result.ok || result.message
      },
    },
    // HU-01 (RF-04): la declara el frontend y el CMS la guarda al comprobar la web;
    // `guardFrontendUrl` descarta cualquier valor que envíe el cliente.
    { name: 'frontendBasePath', label: 'Ruta base en el frontend', type: 'text', maxLength: frontendBasePathMaxLength,
      admin: { readOnly: true, description: 'Ruta bajo la que esa web sirve este sitio (por ejemplo / o /es/). La declara el frontend y se guarda al comprobar la URL; no se edita. Si está vacía y hay URL, vuelva a guardar la ficha para comprobar la web: hasta entonces no se puede ver la página publicada desde el CMS.' },
    },
    { name: 'domains', label: 'Dominios previstos', type: 'array',
      admin: { description: 'Dato administrativo. No configura DNS, TLS ni redirecciones.' }, fields: [
      { name: 'hostname', label: 'Nombre de dominio', type: 'text', required: true,
        validate: (value: unknown) => typeof value === 'string' && domainPattern.test(value) || 'Use un dominio en minúsculas, sin protocolo ni ruta.',
      },
      { name: 'verificationStatus', label: 'Verificación', type: 'select', required: true, defaultValue: 'pending', options: [{ label: 'Pendiente', value: 'pending' }] },
    ] },
  ],
}
