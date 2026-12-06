import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type CollectionSlug } from 'payload'
import config from './editorial.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { PublicReadError, readPublicContent } from '../src/public/v1'

// Runs only against the disposable fixture DB after setup-editorial.ts.
assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_editorial_test')
const payload = await getPayload({ config })
const password = 'disposable-combined-test-password'
const rich = { root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text: 'Development fixture', format: 0, detail: 0, mode: 'normal', style: '' }] }] } }
try {
  const admin = { ...await provisionAdministrator(payload, 'combined-admin@example.test', password), collection: 'users' as const }
  const makeUser = async (role: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `combined-${role}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const editor = await makeUser('editor'); const reviewer = await makeUser('reviewer'); const publisher = await makeUser('publisher')
  const first = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: 'combined-first', name: 'First disposable site', primaryLocale: 'en', market: 'global', status: 'active' } })
  const second = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: 'combined-second', name: 'Second disposable site', primaryLocale: 'en', market: 'global', status: 'active' } })
  for (const site of [first, second]) for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
  }
  const settingsRole = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: 'Gestión de ajustes de prueba', scope: 'site', capabilities: ['settings.manage'] } })
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: editor.id, site: first.id, authorizationRole: settingsRole.id } })
  const call = async (user: typeof editor, slug: string, input: object) => {
    const fields = payload.collections[slug as CollectionSlug]?.config.custom?.illapaEditorial?.contentFields
    assert.ok(Array.isArray(fields))
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input)
  }
  const action = (name: string, doc: { id: string; version: string }, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publish = async (slug: string, doc: { id: string; version: string }) => {
    await call(editor, slug, action('submit', doc)); await call(reviewer, slug, action('approve', doc)); await call(publisher, slug, action('publish', doc))
  }
  const category = await call(editor, 'categories', { action: 'create', siteId: first.siteId, content: { title: 'Private category' } })
  const tag = await call(editor, 'tags', { action: 'create', siteId: first.siteId, content: { title: 'Private tag' } })
  const foreign = await call(editor, 'categories', { action: 'create', siteId: second.siteId, content: { title: 'Other site category' } })
  const travel = { title: 'Private travel resource', category: Number(category.id), tag: Number(tag.id), sections: [{ blockType: 'prose', heading: 'Notes', body: rich }] }
  await assert.rejects(() => call(editor, 'travel-resources', { action: 'create', siteId: first.siteId, content: { ...travel, category: Number(foreign.id) } }), /Referencia no disponible/)
  const resource = await call(editor, 'travel-resources', { action: 'create', siteId: first.siteId, content: travel })
  await publish('travel-resources', resource) // Private references need site membership, not a route claim.
  assert.equal(Reflect.get(await payload.findByID({ collection: 'travel-resources' as CollectionSlug, id: resource.id, draft: false, overrideAccess: true }), '_status'), 'published')
  assert.equal((await payload.db.pool.query("SELECT count(*)::int AS n FROM route_claims WHERE collection='travel-resources'")).rows[0].n, 0)
  await assert.rejects(() => readPublicContent(payload, first.siteId, '/travel-resources/'),
    error => error instanceof PublicReadError && error.status === 404)

  const child = await call(editor, 'categories', { action: 'create', siteId: first.siteId, content: { title: 'Child category', parent: Number(category.id) } })
  await call(editor, 'categories', action('submit', child))
  await call(reviewer, 'categories', action('approve', child))
  await assert.rejects(() => call(publisher, 'categories', action('publish', child)), /Publique primero/)
  await publish('categories', category)
  await call(publisher, 'categories', action('publish', child))

  const page = await call(editor, 'pages', { action: 'create', siteId: first.siteId, content: { title: 'Published page', summary: 'Development fixture', body: rich, pathname: '/combined-page/', pageKind: 'commercial-hub', seo: { title: 'Development fixture', description: 'Development fixture', indexIntent: 'noindex' }, sections: [{ blockType: 'prose', heading: 'Notes', body: rich }] } })
  const settings = await call(editor, 'site-settings', { action: 'create', siteId: first.siteId, content: { title: 'Private site settings' } })
  const navigation = { mainNavigation: [{ label: 'Page', target: { relationTo: 'pages', value: Number(page.id) } }] }
  await assert.rejects(() => call(editor, 'site-settings', action('edit', settings, navigation)), /Publique primero/)
  await publish('pages', page)
  assert.equal((await readPublicContent(payload, first.siteId, '/combined-page/')).title, 'Published page')
  await assert.rejects(() => readPublicContent(payload, second.siteId, '/combined-page/'),
    error => error instanceof PublicReadError && error.status === 404)
  const edited = await call(editor, 'site-settings', action('edit', settings, navigation))
  await publish('site-settings', edited)
  assert.equal((await payload.db.pool.query("SELECT count(*)::int AS n FROM route_claims WHERE collection='site-settings'")).rows[0].n, 0)
  console.log('Combined taxonomy, private extension and site settings policy passed')
} finally { await payload.destroy() }
