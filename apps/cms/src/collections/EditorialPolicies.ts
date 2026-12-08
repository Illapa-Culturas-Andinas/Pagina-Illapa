import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionBeforeOperationHook, type CollectionConfig, type Field, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { requireAuthorityRecipient } from '../access/separationOfDuties'
import { currentActor, lockAuthority } from '../editorial/authority'
import { readAuthority, requireSiteCapability, siteScope } from '../access/permissions'
import { attestAuthorityActor } from '../operations/identityAttestation'
import { editorialTypes, pageProfiles } from './content/fields'
import { isProfileKey } from '../profiles/model'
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
const siteField: Field = { name: 'siteKey', type: 'text', required: true, label: 'Identificador del sitio' }
const actorField: Field = { name: 'actor', label: 'Actor', type: 'number', admin: { readOnly: true } }

async function delegatedSites(req: PayloadRequest): Promise<string[]> {
  return (await siteScope(req, 'policies.manage', true)).map(site => site.site_id)
}

const read: Access = async ({ req }) => {
  if (req.user?.collection !== 'users') return false
  const sites = await delegatedSites(req)
  const archived = await readAuthority(req, async (db, actor) =>
    (await db.execute<{ site_id: string }>(sql`SELECT site_id FROM sites
      WHERE status = 'archived' AND illapa_is_administrator(${actor})`)).rows)
  const readable = [...new Set([...sites, ...archived.map(site => site.site_id)])]
  return readable.length ? { siteKey: { in: readable } } : false
}

export const PolicyDelegations: CollectionConfig = {
  slug: 'policy-delegations', labels: { singular: 'Delegación de políticas', plural: 'Delegaciones de políticas' }, disableDuplicate: true, graphQL: false,
  admin: { defaultColumns: ['siteKey', 'user', 'decision', 'actor', 'createdAt'],
    description: 'Registre una decisión de delegación o revocación de políticas en un solo sitio. Las decisiones previas permanecen en el historial.' },
  access: { read: isAdministrator, create: isAdministrator, update: deny, delete: deny },
  hooks: {
    beforeOperation: [guard(['user', 'decision', 'siteKey'])],
    beforeChange: [async ({ req, data }) => {
      const db = await lockAuthority(req)
      const actor = await currentActor(req)
      if (actor.role !== 'administrator' || actor.id === Number(data.user)) throw new APIError('Se requiere otro administrador global.', 403)
      if (data.decision === 'grant') await requireAuthorityRecipient(db, Number(data.user))
      // Revocation stays available on archived sites.
      if (await siteStatus(db, data.siteKey) === 'archived' && data.decision === 'grant') throw new APIError('El sitio está archivado.', 409)
      await attestAuthorityActor(db, actor.id)
      return { ...data, actor: actor.id }
    }],
  },
  fields: [siteField, { name: 'user', label: 'Cuenta', type: 'relationship', relationTo: 'users', required: true },
    { name: 'decision', label: 'Decisión', type: 'select', required: true,
      options: [{ label: 'Delegar', value: 'grant' }, { label: 'Revocar', value: 'revoke' }] }, actorField],
}

export const EditorialPolicies: CollectionConfig = {
  slug: 'editorial-policies', labels: { singular: 'Política editorial', plural: 'Políticas editoriales' }, disableDuplicate: true, graphQL: false,
  admin: { defaultColumns: ['siteKey', 'model', 'profile', 'revision', 'reviewers', 'actor'],
    description: 'Las políticas definen la revisión y publicación futuras por sitio, tipo de contenido y, para páginas, perfil. Cada cambio se registra como una versión nueva.' },
  access: { read, create: async ({ req }) => (await delegatedSites(req)).length > 0,
    update: deny, delete: deny },
  // Uniqueness of (siteKey, model, profile, revision), NULL profile included, is a
  // PostgreSQL expression index (migration 20261207_010000_profiles).
  hooks: {
    beforeOperation: [guard(['siteKey', 'model', 'profile', 'reviewers', 'revision', 'independentPublisher', 'extraReviewerRole', 'reviewOnly', 'allowDirect', 'directProfiles'])],
    beforeChange: [async ({ req, data }) => {
      const db = await lockAuthority(req)
      const actor = await currentActor(req)
      const { rows: [site] } = await db.execute<{ id: number }>(sql`SELECT id FROM sites WHERE site_id = ${data.siteKey}`)
      if (!site) throw new APIError('Indique un sitio válido.', 400)
      await requireSiteCapability(req, site.id, 'policies.manage')
      if (await siteStatus(db, data.siteKey) === 'archived') throw new APIError('El sitio está archivado.', 409)
      // Revisions are consecutive per scope: site × collection × profile (NULL: the collection).
      const profile = typeof data.profile === 'string' && data.profile ? data.profile : null
      const latest = await db.execute<{ revision: number }>(sql`SELECT revision FROM editorial_policies WHERE site_key=${data.siteKey}
        AND model=${data.model} AND profile IS NOT DISTINCT FROM ${profile} ORDER BY revision DESC LIMIT 1`)
      if (data.revision !== Number(latest.rows[0]?.revision ?? 0) + 1) throw new APIError('Indique la siguiente versión consecutiva de la política.', 409)
      await attestAuthorityActor(db, actor.id)
      return { ...data, profile, actor: actor.id }
    }],
  },
  fields: [siteField, { name: 'model', label: 'Tipo de contenido', type: 'select', required: true, options: [
    ...editorialTypes.map(value => ({ value, label: ({ tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias',
      articles: 'Artículos', pages: 'Páginas', categories: 'Categorías', tags: 'Etiquetas' })[value] })),
    { label: 'Ajustes del sitio', value: 'site-settings' }, { label: 'Registros declarativos', value: 'declarative-entries' },
  ] },
    // ADR-006/007: a page profile may have its own policy; without one the policy
    // of Páginas applies. Values: a built-in profile or `declarative:<clave>`.
    { name: 'profile', type: 'text', label: 'Perfil de página (opcional)',
      admin: { condition: data => data.model === 'pages', description: 'Vacío: política de todas las páginas. Ejemplos: tour, article, declarative:ficha-tecnica.' },
      validate: (value: unknown, { siblingData }: { siblingData: unknown }) => value == null || value === '' ||
        (siblingData as { model?: unknown }).model === 'pages' && isProfileKey(value) || 'Indique un perfil de página válido.' },
    { name: 'revision', label: 'Número de versión', type: 'number', required: true, min: 1, validate: integer(2147483647) },
    { name: 'reviewers', label: 'Aprobaciones requeridas', type: 'number', required: true, min: 1, max: 8, defaultValue: 1, validate: integer(8) },
    { name: 'extraReviewerRole', type: 'select', label: 'Capacidad adicional para aprobar', options: [
      { label: 'Editar borradores', value: 'editor' }, { label: 'Publicar versiones aprobadas', value: 'publisher' },
    ] },
    { name: 'reviewOnly', type: 'checkbox', defaultValue: false, label: 'Impedir publicación de esta ronda' },
    { name: 'allowDirect', type: 'checkbox', defaultValue: false, label: 'Permitir publicación directa',
      admin: { condition: data => data.model === 'pages' },
      validate: (value, { siblingData }) => !value || (siblingData as { model?: unknown }).model === 'pages' || 'La publicación directa configurable se aplica a Páginas.' },
    { name: 'directProfiles', type: 'json', defaultValue: [], label: 'Perfiles con publicación directa',
      admin: { condition: data => data.model === 'pages' && data.allowDirect === true,
        components: { Field: '/admin/users/PublicationProfiles#PublicationProfiles' } },
      validate: (value, { siblingData }) => value == null || Array.isArray(value) && (value.length === 0 || (siblingData as { model?: unknown }).model === 'pages') &&
        new Set(value).size === value.length && value.every(profile => pageProfiles.some(option => option.value === profile)) || 'Seleccione perfiles válidos.' },
    { name: 'independentPublisher', type: 'checkbox', defaultValue: false, label: 'Exigir un publicador distinto del autor y de los revisores' }, actorField],
}
