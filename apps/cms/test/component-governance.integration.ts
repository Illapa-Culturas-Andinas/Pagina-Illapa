import assert from 'node:assert/strict'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { templateCommand } from '../src/editorial/composition/templates'
import { templateWorkspace } from '../src/editorial/composition/endpoints'
import { readPublicPageV2 } from '../src/public/v2'
import { PublicReadError } from '../src/public/query'
import { readPublicContent } from '../src/public/v1'
import { readPublicRouteV2 } from '../src/public/route-v2'
import { readPublicListingV2 } from '../src/public/listing-v2'

assert.equal(new URL(process.env.DATABASE_URL ?? '').username, 'illapa_app')
assert.match(new URL(process.env.DATABASE_URL ?? '').pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
const payload = await getPayload({ config })
const stamp = Date.now().toString(36)
type Doc = { id: string; version: string }
type Template = { id: string; revision: number }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
try {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  const account = async (name: string) => ({ ...(await payload.find({ collection: 'users', where: { email: { equals: `${prefix}-${name}@example.test` } }, depth: 0, limit: 1 })).docs[0], collection: 'users' }) as TypedUser
  const admin = await account('admin'), editor = await account('editor'), reviewer = await account('reviewer'), publisher = await account('publisher')
  assert.ok(admin.id && editor.id && reviewer.id && publisher.id)
  const command = async (actor: TypedUser, collection: 'pages' | 'site-settings' | 'categories', input: object) => editorialCommand(await createLocalReq({ user: actor }, payload), collection,
    payload.collections[collection].config.custom?.illapaEditorial?.contentFields, input) as Promise<Doc>
  const publish = async (collection: 'pages' | 'site-settings', doc: Doc) => {
    for (const [actor, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await command(actor, collection, { action, id: doc.id, expectedVersion: doc.version })
    return doc
  }
  const status = async (work: Promise<unknown>) => { try { await work; return 200 } catch (error) { return error instanceof APIError || error instanceof PublicReadError ? error.status : 500 } }
  const external = { blockType: 'governed-image', heading: 'Montaña', source: 'external', externalUrl: 'https://images.example.org/photo.jpg', alt: 'Nevado de prueba', license: 'CC BY 4.0', credit: 'Autora de prueba' }
  const categorySlug = `external-policy-${stamp}`
  const category = await command(admin, 'categories', { action: 'create', siteId: 'illapa-es', content: { title: 'Política de imágenes', slug: categorySlug, description: 'Prueba de la política publicada de imágenes externas' } })
  await command(admin, 'categories', { action: 'publish-direct', id: category.id, expectedVersion: category.version })
  const content = { title: `Política ${stamp}`, summary: 'Imagen externa gobernada', slug: `external-${stamp}`, body: rich('Introducción'),
    seo: { title: 'Imagen externa', description: 'Prueba de derechos', indexIntent: 'noindex' }, categories: [Number(category.id)], sections: [external] }
  for (const pageKind of ['destination', 'article', 'institutional']) {
    await assert.rejects(command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content: { ...content,
      slug: `${content.slug}-${pageKind}`, pageKind, sections: [{ blockType: 'itinerary', stages: [] }] } }),
    (error: unknown) => error instanceof APIError && error.message.includes('perfil'))
  }
  assert.equal(await status(command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content })), 400, 'no published host policy')
  let settings = await command(admin, 'site-settings', { action: 'create', siteId: 'illapa-es', content: { title: `Política de medios ${stamp}`, externalImageHosts: 'images.example.org' } })
  assert.equal(await status(command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content })), 400, 'draft settings cannot grant a host')
  await command(admin, 'site-settings', { action: 'publish-direct', id: settings.id, expectedVersion: settings.version })
  assert.equal(await status(command(editor, 'pages', { action: 'create', siteId: 'illapa-en', content })), 400, 'host policy is site-specific')
  assert.equal(await status(command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content: { ...content, sections: [{ ...external, credit: '' }] } })), 200, 'draft may be incomplete')
  const page = await publish('pages', await command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content: { ...content, slug: content.slug + '-valid' } }))
  const pathname = `/${content.slug}-valid/`
  const read = () => readPublicPageV2(payload, 'illapa-es', pathname)
  const listing = () => readPublicListingV2(payload, { siteId: 'illapa-es', category: `/${categorySlug}/`, cursor: null, limit: 10 })
  const image = (await read()).components.find(item => item.type === 'image')
  assert.equal((await readPublicRouteV2(payload, 'illapa-es', pathname)).components.some(item => item.type === 'image'), true, 'route contract accepts the same authorized external image and profile')
  assert.equal((await listing()).items.some(item => item.pathname === pathname), true)
  assert.equal(await status(readPublicContent(payload, 'illapa-es', pathname)), 404, 'new external images are explicitly v2-only; the v1 contract stays frozen')
  assert.ok(image && image.type === 'image' && 'source' in image.image)
  assert.equal(image.image.source, 'external')
  assert.equal(image.instance?.schemaVersion, 1)
  assert.equal(image.image.credit, external.credit)
  const saved = await payload.findByID({ collection: 'pages', id: page.id, draft: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }
  assert.equal(saved.sections[0].schemaVersion, 1)
  // A draft removal does not revoke the published policy.
  settings = await command(admin, 'site-settings', { action: 'edit', id: settings.id, expectedVersion: settings.version, content: { externalImageHosts: '' } })
  assert.equal((await read()).components.some(item => item.type === 'image'), true)
  await command(admin, 'site-settings', { action: 'publish-direct', id: settings.id, expectedVersion: settings.version })
  assert.equal(await status(read()), 503, 'published host revocation never serves stale external content')
  assert.equal(await status(listing()), 503, 'listing applies the same published host policy and never lists stale unavailable content')
  settings = await command(admin, 'site-settings', { action: 'edit', id: settings.id, expectedVersion: settings.version, content: { externalImageHosts: 'images.example.org' } })
  await command(admin, 'site-settings', { action: 'publish-direct', id: settings.id, expectedVersion: settings.version })
  assert.equal((await read()).components.some(item => item.type === 'image'), true)
  settings = await command(admin, 'site-settings', { action: 'edit', id: settings.id, expectedVersion: settings.version, content: { externalImageHosts: '' } })
  // Link a global template, then retire its image slot and revoke the host.
  const template = (input: object) => createLocalReq({ user: admin }, payload).then(req => templateCommand(req, input)) as Promise<Template>
  const workspace = async (id: string) => {
    const req = await createLocalReq({ user: admin }, payload); Object.assign(req, { url: `http://localhost/api/templates/workspace?id=${id}` })
    const response = await templateWorkspace(req); assert.equal(response.status, 200)
    return (await response.json()).selected as { structure: { mode: string; slots: { slotId: string; type: string; label: string }[] }; impact: { hash: string; policyConflicts: unknown[] } }
  }
  let t = await template({ action: 'create', content: { title: `Política compartida ${stamp}`, mode: 'flexible', slots: [{ type: 'governed-image', label: 'Foto' }, { type: 'faq', label: 'FAQ' }] } })
  const original = (await workspace(t.id)).structure
  const tpublish = async () => template({ action: 'publish', id: t.id, expectedRevision: t.revision, direct: true, impactHash: (await workspace(t.id)).impact.hash })
  await tpublish()
  const edited = await command(editor, 'pages', { action: 'edit', id: page.id, expectedVersion: page.version,
    content: { template: Number(t.id), sections: [{ ...saved.sections[0], slot: original.slots[0].slotId }] } })
  await publish('pages', edited)
  const slots = original.slots.map(({ slotId, label }) => ({ slotId, label }))
  t = await template({ action: 'edit', id: t.id, expectedRevision: t.revision, content: { title: `Política compartida ${stamp}`, mode: 'flexible', slots: [slots[1]] } })
  await tpublish()
  await command(admin, 'site-settings', { action: 'publish-direct', id: settings.id, expectedVersion: settings.version })
  assert.equal((await read()).components.some(item => item.type === 'image'), false, 'retired image does not require a revoked host')
  t = await template({ action: 'edit', id: t.id, expectedRevision: t.revision, content: { title: `Política compartida ${stamp}`, mode: 'flexible', slots } })
  assert.ok((await workspace(t.id)).impact.policyConflicts.length)
  assert.equal(await status(tpublish()), 409, 'global restoration cannot reactivate an unauthorized host')
  assert.equal((await read()).components.some(item => item.type === 'image'), false, 'blocked template publication does not take a working page down')
  await assert.rejects(command(editor, 'pages', { action: 'create', siteId: 'illapa-es', content: { ...content, slug: content.slug + '-bad-profile',
    pageKind: 'institutional', sections: [{ blockType: 'hero', schemaVersion: 1, heading: 'Portada incompatible' }] } }), (error: unknown) => error instanceof APIError && error.message.includes('perfil'))
  await assert.rejects(payload.db.pool.query('UPDATE _pages_v_blocks_governed_image SET schema_version=2 WHERE _parent_id=$1', [edited.version]),
    (error: unknown) => !!error && typeof error === 'object' && 'code' in error && (error.code === '23514' || error.code === '42501'))
  console.log('E: governed external image policy, rights, native version, draft/published settings, site isolation and global reactivation verified as illapa_app')
} finally { await payload.destroy() }
