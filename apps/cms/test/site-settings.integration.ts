import assert from 'node:assert/strict'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { settingsFields } from '../src/collections/SiteSettings'
import { editorialCommand } from '../src/editorial/workflow'
import Ajv from 'ajv'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { PublicV1Client } from '../../../packages/contracts/public-v1.client.ts'
import { isPublicSettingsV1 } from '../src/public/catalog-contract'
import { publishImage } from './publish-image'

assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_ter10_test')
const payload = await getPayload({ config })
const fields = settingsFields().map(field => 'name' in field ? field.name : '')
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const validatePublicSettings = ajv.compile({ ...openapi, $ref: '#/components/schemas/PublicSettingsV1' })
try {
  const actor = async (role: string) => {
    const result = await payload.find({ collection: 'users', where: { email: { equals: `ter10-${role}@example.test` } } })
    assert.ok(result.docs[0])
    return { ...result.docs[0], collection: 'users' as const }
  }
  const [editor, reviewer, publisher, outsider, admin] = await Promise.all(['editor', 'reviewer', 'publisher', 'outsider', 'admin'].map(actor))
  const grant = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: 'Edición de ajustes TER-13', scope: 'site',
      capabilities: ['pages.read', 'pages.create', 'pages.update', 'pages.submit', 'media.read', 'media.manage', 'settings.manage'] } })
  for (const [user, siteId] of [[editor, 'ter10-en'], [outsider, 'ter10-other']] as const) {
    const { docs: [site] } = await payload.find({ collection: 'sites', where: { siteId: { equals: siteId } } })
    const { docs: [membership] } = await payload.find({ collection: 'site-memberships',
      where: { and: [{ site: { equals: site.id } }, { user: { equals: user.id } }] } })
    await payload.update({ collection: 'site-memberships', id: membership.id, user: admin, overrideAccess: false,
      data: { authorizationRole: grant.id } })
  }
  const call = async (user: typeof editor, data: object) => editorialCommand(await createLocalReq({ user }, payload), 'site-settings', fields, data)
  const create = (siteId: string) => ({ action: 'create', siteId, content: { title: 'Settings fixture' } })
  const race = await Promise.allSettled([call(editor, create('ter10-en')), call(editor, create('ter10-en'))])
  const successes = race.filter(result => result.status === 'fulfilled')
  assert.equal(successes.length, 1)
  const doc = successes[0].value
  await call(outsider, create('ter10-other'))
  const update = { id: doc.id, expectedVersion: doc.version }
  await assert.rejects(() => call(outsider, { ...update, action: 'edit', content: { title: 'Forbidden' } }))
  const restricted = await payload.find({ collection: 'site-settings', user: outsider, overrideAccess: false, draft: true })
  assert.equal(restricted.totalDocs, 1)
  assert.notEqual(String(restricted.docs[0].id), doc.id)
  await assert.rejects(() => payload.update({ collection: 'site-settings', id: doc.id, overrideAccess: true, data: { title: 'Direct update' } }))
  const login = await fetch(process.env.CMS_TEST_REST_URL + '/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: editor.email, password: 'ter10-disposable-editorial-password' }) })
  assert.equal(login.status, 200)
  const token = (await login.json()).token
  const direct = await fetch(process.env.CMS_TEST_REST_URL + '/api/site-settings/' + doc.id, { method: 'PATCH', headers: { authorization: 'JWT ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Direct update' }) })
  assert.equal(direct.status, 403)
  const link = (id: number) => ({ mainNavigation: [{ label: 'Home', target: { relationTo: 'pages', value: id } }] })
  const other = await payload.find({ collection: 'pages', user: outsider, overrideAccess: false, draft: true })
  assert.ok(other.docs[0])
  await assert.rejects(() => call(editor, { ...update, action: 'edit', content: link(other.docs[0].id) }))
  const draft = await editorialCommand(await createLocalReq({ user: editor }, payload), 'pages', (await import('../src/collections/content/fields')).contentFields('pages').map(f => 'name' in f ? f.name : ''), { action: 'create', siteId: 'ter10-en', content: { title: 'Unpublished target' } })
  await assert.rejects(() => call(editor, { ...update, action: 'edit', content: link(Number(draft.id)) }))
  const published = await payload.find({ collection: 'pages', user: editor, overrideAccess: false, where: { _status: { equals: 'published' } } })
  assert.ok(published.docs[0])
  const edited = await call(editor, { ...update, action: 'edit', content: link(published.docs[0].id) })
  const links = async (slot: string) => (await payload.db.pool.query(`SELECT target_collection, target_id, field_path FROM content_links
    WHERE collection='site-settings' AND document_id=$1 AND slot=$2`, [doc.id, slot])).rows
  assert.deepEqual(await links('draft'), [{ target_collection: 'pages', target_id: String(published.docs[0].id), field_path: 'mainNavigation.target' }])
  const current = { ...update, expectedVersion: edited.version }
  await call(editor, { ...current, action: 'submit' })
  await assert.rejects(() => call(reviewer, { ...update, action: 'approve' }))
  await assert.rejects(() => call(editor, { ...current, action: 'approve' }))
  await call(reviewer, { ...current, action: 'approve' })
  await assert.rejects(() => call(reviewer, { ...current, action: 'publish' }))
  const publishedSettings = await call(publisher, { ...current, action: 'publish' })
  assert.deepEqual(await links('published'), await links('draft'))
  const publicSettings = async () => {
    const response = await fetch(process.env.CMS_TEST_REST_URL + '/public/v1/settings?siteId=ter10-en')
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    const body = await response.json()
    assert.equal(isPublicSettingsV1(body), true)
    assert.equal(validatePublicSettings(body), true, ajv.errorsText(validatePublicSettings.errors))
    return body
  }
  const before = await publicSettings()
  assert.deepEqual(await new PublicV1Client(process.env.CMS_TEST_REST_URL!).getSettings({ siteId: 'ter10-en' }), before)
  assert.equal(before.contact, undefined)
  assert.equal(before.seo, undefined)
  const revised = await call(editor, { id: doc.id, expectedVersion: publishedSettings.version, action: 'edit', content: {
    contactName: 'Fixture contact', contactEmail: 'contact@example.test',
    seoTitle: 'Fixture SEO', seoDescription: 'Approved test description', indexIntent: 'noindex',
  } })
  assert.deepEqual(await publicSettings(), before, 'draft settings must not leak through the public route')
  const next = { id: doc.id, expectedVersion: revised.version }
  await call(editor, { ...next, action: 'submit' })
  await call(reviewer, { ...next, action: 'approve' })
  assert.deepEqual(await publicSettings(), before, 'approval alone does not change the public snapshot')
  await call(publisher, { ...next, action: 'publish' })
  const after = await publicSettings()
  assert.deepEqual(after.contact, { name: 'Fixture contact', email: 'contact@example.test' })
  assert.deepEqual(after.seo, { title: 'Fixture SEO', description: 'Approved test description', indexIntent: 'noindex' })
  // Market branding and one submenu level, from an approved snapshot only.
  assert.equal(after.logo, null)
  assert.equal(after.market, 'global')
  const base = process.env.CMS_TEST_REST_URL!
  const listing = await (await fetch(base + '/public/v1/listing?siteId=ter10-en&model=pages&limit=1')).json()
  const { docs: [target] } = await payload.find({ collection: 'pages', user: editor, overrideAccess: false,
    where: { pathname: { equals: listing.items[0].pathname }, site: { equals: (await payload.db.pool.query("SELECT id FROM sites WHERE site_id='ter10-en'")).rows[0].id } } })
  assert.ok(target)
  const logo = await publishImage({ payload, base, token, actors: { editor, reviewer, publisher }, siteId: 'ter10-en',
    title: 'Brand logo', color: { r: 20, g: 120, b: 20 } })
  const menu = (label: string) => ({ label, target: { relationTo: 'pages', value: target.id } })
  const current2 = await payload.db.pool.query("SELECT version_id FROM editorial_resources WHERE collection='site-settings' AND document_id=$1", [doc.id])
  const branded = await call(editor, { id: doc.id, expectedVersion: current2.rows[0].version_id, action: 'edit', content: {
    logo: logo.id, mainNavigation: [{ ...menu('Parent'), subItems: [menu('Child')] }], footerNavigation: [menu('Footer')],
  } })
  assert.deepEqual(await publicSettings(), after, 'draft branding must not leak')
  const step = { id: doc.id, expectedVersion: branded.version }
  await call(editor, { ...step, action: 'submit' })
  await call(reviewer, { ...step, action: 'approve' })
  await call(publisher, { ...step, action: 'publish' })
  const brand = await publicSettings()
  const pathname = listing.items[0].pathname
  assert.deepEqual(brand.mainNavigation, [{ label: 'Parent', pathname, children: [{ label: 'Child', pathname }] }])
  assert.deepEqual(brand.footerNavigation, [{ label: 'Footer', pathname }])
  assert.equal(brand.logo.alt, 'Brand logo alt')
  const logoResponse = await fetch(base + brand.logo.urls.card)
  assert.equal(logoResponse.status, 200)
  assert.equal(logoResponse.headers.get('content-type'), 'image/webp')
  const query = Object.fromEntries(new URL(brand.logo.urls.card, base).searchParams)
  assert.ok((await new PublicV1Client(base).getImage({ siteId: 'ter10-en', brand: 'logo', variant: 'card', generation: query.generation })).byteLength > 0)
  assert.equal((await fetch(base + brand.logo.urls.card.replace('siteId=ter10-en', 'siteId=ter10-other'))).status, 404)
  await logo.withdraw()
  assert.equal((await publicSettings()).logo, null)
  assert.equal((await fetch(base + brand.logo.urls.card)).status, 404)
  // A withdrawn logo blocks further drafts until an editor removes it explicitly.
  const published2 = (await payload.db.pool.query("SELECT version_id FROM editorial_resources WHERE collection='site-settings' AND document_id=$1", [doc.id])).rows[0].version_id
  await assert.rejects(() => call(editor, { id: doc.id, expectedVersion: published2, action: 'edit', content: { tagline: 'Blocked' } }), /Medio no disponible/)
  const cleared = await call(editor, { id: doc.id, expectedVersion: published2, action: 'edit', content: { logo: null } })
  const clear = { id: doc.id, expectedVersion: cleared.version }
  await call(editor, { ...clear, action: 'submit' })
  await call(reviewer, { ...clear, action: 'approve' })
  await call(publisher, { ...clear, action: 'publish' })
  assert.equal((await publicSettings()).logo, null)
  console.log('TER-13 settings: market, governed logo, submenu, draft isolation and withdrawal passed')
} finally { await payload.destroy() }
