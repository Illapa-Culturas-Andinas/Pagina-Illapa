import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type CollectionSlug, type Payload } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

export const markets = [['illapa-en', 'en', 'global'], ['illapa-es', 'es', 'PE'], ['illapa-pt', 'pt', 'BR']] as const
export const email = (role: string) => `ter40-${role}@example.test`
export const password = () => {
  assert.ok(process.env.TER40_TEST_PASSWORD, 'Se requiere TER40_TEST_PASSWORD')
  return process.env.TER40_TEST_PASSWORD
}
export function assertDisposable() {
  const url = new URL(process.env.DATABASE_URL ?? '')
  assert.equal(url.hostname, '127.0.0.1')
  assert.match(url.port, /^[1-9]\d{0,4}$/, 'explicit loopback PostgreSQL port required')
  assert.ok(Number(url.port) <= 65535)
  assert.equal(url.username, 'illapa_app')
  assert.match(url.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
}
export const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0,
  children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0,
    children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
export type Actor = Awaited<ReturnType<typeof provisionAdministrator>> & { collection: 'users' }

export async function command(payload: Payload, actor: Actor, slug: CollectionSlug, input: object) {
  const fields = payload.collections[slug].config.custom?.illapaEditorial?.contentFields
  assert.ok(Array.isArray(fields))
  return editorialCommand(await createLocalReq({ user: actor }, payload), slug, fields, input)
}

export async function seed() {
  assertDisposable()
  const payload = await getPayload({ config })
  try {
    const existing = await payload.find({ collection: 'users', where: { email: { equals: email('admin') } }, limit: 1 })
    const admin: Actor = { ...(existing.docs[0] ?? await provisionAdministrator(payload, email('admin'), password())), collection: 'users' }
    const actors = new Map<string, Actor>()
    for (const role of ['editor', 'reviewer', 'publisher', 'outsider']) {
      const found = await payload.find({ collection: 'users', where: { email: { equals: email(role) } }, limit: 1 })
      const user = found.docs[0] ?? await payload.create({ collection: 'users', user: admin, overrideAccess: false,
        data: { email: email(role), password: password(), role: 'member' } })
      actors.set(role, { ...user, collection: 'users' })
    }
    for (const [siteId, primaryLocale, market] of markets) {
      const found = await payload.find({ collection: 'sites', where: { siteId: { equals: siteId } }, limit: 1 })
      const site = found.docs[0] ?? await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
        data: { siteId, name: `Administración ${primaryLocale}`, primaryLocale, market, status: 'active',
          domains: [{ hostname: `previsto-${primaryLocale}.example.test`, verificationStatus: 'pending' }] } })
      if (primaryLocale === 'pt' && !found.docs[0]) {
        for (const role of ['editor', 'reviewer', 'publisher'] as const) {
          await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
            data: { site: site.id, user: actors.get(role)!.id, role } })
        }
      }
      const existingPage = await payload.find({ collection: 'pages', draft: true, where: { site: { equals: site.id } }, limit: 1 })
      const previous = existingPage.docs[0] && (await payload.db.pool.query("SELECT version_id FROM editorial_resources WHERE collection='pages' AND document_id=$1", [String(existingPage.docs[0].id)])).rows[0]
      const page = await command(payload, admin, 'pages', { ...(previous ? { action: 'edit', id: String(existingPage.docs[0].id), expectedVersion: previous.version_id } : { action: 'create', siteId }), content: {
        title: `Página ${primaryLocale}`, summary: 'Resumen público', pageKind: 'institutional', slug: 'recursos', body: rich('Contenido de prueba'),
        seo: { title: 'Título de página', description: 'Descripción de página' },
      } })
      await command(payload, admin, 'pages', { action: 'publish-direct', id: page.id, expectedVersion: page.version })
      const target = { relationTo: 'pages', value: Number(page.id) }
      const settings = await command(payload, admin, 'site-settings', { action: 'create', siteId, content: {
        title: `Marca histórica ${primaryLocale}`, tagline: `Lema ${primaryLocale}`, contactEmail: `contacto-${primaryLocale}@example.test`,
        mainNavigation: [{ label: 'Principal', target, subItems: [{ label: 'Submenú histórico', target }] }],
        footerNavigation: [{ label: 'Pie histórico', target }],
      } })
      await command(payload, admin, 'site-settings', { action: 'publish-direct', id: settings.id, expectedVersion: settings.version })
    }
    console.log('Fixtures publicados con illapa_app: EN, ES y PT')
  } finally { await payload.destroy() }
}
