import assert from 'node:assert/strict'
import Ajv from 'ajv'
import openapi from '../../../packages/contracts/public-v1.openapi.json'
import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type CollectionSlug } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import config from './editorial.config'
import { editorialCommand } from '../src/editorial/workflow'
import { fixtureOwnerPool, ownerFixture } from './owner-fixture'
import { GET as listing } from '../src/app/public/v1/listing/route'
import { GET as settings } from '../src/app/public/v1/settings/route'
import { publicSnapshot, publicReadBudgetMs } from '../src/public/snapshot'
import { publicResponse } from '../src/public/http'

// Seed with setup-editorial.ts and combined.integration.ts in a fresh disposable database.
assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_editorial_test')
const siteId = 'combined-first'
process.env.PUBLIC_READ_SITE_IDS = siteId + ',combined-second'
const payload = await getPayload({ config })
const fixtureOwner = fixtureOwnerPool(payload)
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const validateListing = ajv.compile({ ...openapi, $ref: '#/components/schemas/PublicListingV1' })
const validateSettings = ajv.compile({ ...openapi, $ref: '#/components/schemas/PublicSettingsV1' })
const get = (handler: typeof listing, query: string, site = siteId) =>
  handler(new Request('http://example.test/?siteId=' + site + query))
try {
  const call = async (role: string, collection: CollectionSlug, input: object) => {
    const { docs: [account] } = await payload.find({ collection: 'users', where: { email: { equals: `combined-${role}@example.test` } } })
    const req = await createLocalReq({ user: { ...account, collection: 'users' } }, payload)
    return editorialCommand(req, collection, payload.collections[collection].config.custom?.illapaEditorial.contentFields, input)
  }
  const site = (await payload.db.pool.query('SELECT id FROM sites WHERE site_id=$1', [siteId])).rows[0].id
  async function current(collection: CollectionSlug, document?: string) {
    const { rows: [row] } = await payload.db.pool.query(`SELECT document_id AS id,version_id AS version
      FROM editorial_resources WHERE site_id=$1 AND collection=$2 AND ($3::text IS NULL OR document_id=$3)
      ORDER BY document_id LIMIT 1`, [site, collection, document ?? null])
    assert.ok(row)
    return row
  }
  async function draft(collection: CollectionSlug, content: object, document?: string) {
    const row = await current(collection, document)
    return call('editor', collection, { action: 'edit', id: row.id, expectedVersion: row.version, content })
  }
  const category = await current('categories')
  // TER-34: reviewed media rows are fabricated as the schema owner (ownerFixture).
  const { rows: [asset] } = await ownerFixture(fixtureOwner, client => client.query(`INSERT INTO media
    (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
    SELECT $1,'Fixture','Test','Test evidence',$2,'published',id,'{"original":"private-fixture-key"}'::jsonb
    FROM users WHERE email='combined-editor@example.test' RETURNING id,author_id`, [site, randomUUID()]))
  await fixtureOwner.query("INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES ($1,'en','Fixture','Fixture')", [asset.id])
  const page = await draft('pages', { categories: [Number(category.id)],
    sections: [{ blockType: 'governed-image', heading: 'Fixture', image: asset.id }] })
  for (const [role, action] of [['editor', 'submit'], ['reviewer', 'approve'], ['publisher', 'publish']]) {
    await call(role, 'pages', { action, id: page.id, expectedVersion: page.version })
  }
  await draft('pages', { title: 'UNPUBLISHED', categories: [] })
  await draft('categories', { title: 'UNPUBLISHED', slug: 'unpublished' }, category.id)
  await draft('site-settings', { title: 'UNPUBLISHED' })

  const rich = { root: { type: 'root', version: 1, direction: null, format: '', indent: 0,
    children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0,
      children: [{ type: 'text', version: 1, text: 'Fixture', format: 0, detail: 0, mode: 'normal', style: '' }] }] } }
  const following = await call('editor', 'pages', { action: 'create', siteId, content: {
    title: 'Following page', summary: 'Development fixture', body: rich, pathname: '/zz-following/',
    pageKind: 'commercial-hub', seo: { title: 'Fixture', description: 'Fixture', indexIntent: 'noindex' },
    sections: [{ blockType: 'prose', heading: 'Fixture', body: rich }],
  } })
  for (const [role, action] of [['editor', 'submit'], ['reviewer', 'approve'], ['publisher', 'publish']]) {
    await call(role, 'pages', { action, id: following.id, expectedVersion: following.version })
  }

  const list = await get(listing, '&model=pages&category=private-category')
  assert.equal(list.status, 200)
  assert.match(list.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.match(list.headers.get('cache-control') ?? '', /no-store/)
  const listed = await list.json()
  assert.equal(validateListing(listed), true, ajv.errorsText(validateListing.errors))
  assert.deepEqual(listed.items, [{ title: 'Published page', pathname: '/combined-page/', summary: 'Development fixture' }])
  const beforeWithdrawal = await (await get(listing, '&model=pages&limit=1')).json()
  assert.equal(validateListing(beforeWithdrawal), true, ajv.errorsText(validateListing.errors))
  assert.equal(beforeWithdrawal.items[0].pathname, '/combined-page/')
  assert.equal(beforeWithdrawal.nextPage, 2)
  assert.equal(beforeWithdrawal.truncated, false)
  for (const query of ['&model=pages&category=unpublished', '&model=tags', '&model=pages&tag=missing']) {
    assert.deepEqual((await (await get(listing, query)).json()).items, [])
  }
  assert.deepEqual((await (await get(listing, '&model=pages', 'combined-second')).json()).items, [])
  const first = await (await get(listing, '&model=categories&limit=1')).json()
  assert.deepEqual(first.items, [{ slug: 'child-category', title: 'Child category', parent: 'private-category' }])
  assert.equal(first.nextPage, 2)
  const second = await (await get(listing, '&model=categories&limit=1&page=2')).json()
  assert.deepEqual(second.items, [{ slug: 'private-category', title: 'Private category', parent: null }])
  assert.equal(second.nextPage, null)
  assert.equal(second.truncated, false)
  const settingsDTO = await (await get(settings, '')).json()
  assert.equal(validateSettings(settingsDTO), true, ajv.errorsText(validateSettings.errors))
  assert.equal(settingsDTO.title, 'Private site settings')
  assert.equal(settingsDTO.locale, 'en')
  assert.deepEqual(settingsDTO.mainNavigation, [{ label: 'Page', pathname: '/combined-page/' }])
  assert.deepEqual(settingsDTO.footerNavigation, [])
  assert.equal(Object.hasOwn(settingsDTO, 'domains'), false)
  assert.equal((await get(settings, '', 'combined-second')).status, 404)
  const setNativeTitle = (value: string) => payload.db.pool.query(
    'UPDATE _pages_v SET version_title=$1 WHERE id=$2 AND parent_id=$3', [value, page.version, page.id])
  await setNativeTitle('Simulated damaged snapshot')
  try {
    assert.equal((await get(listing, '&model=pages')).status, 503)
    assert.equal((await get(settings, '')).status, 503)
  } finally { await setNativeTitle('Published page') }
  await ownerFixture(fixtureOwner, client => client.query("INSERT INTO media_withdrawals (media_id,actor_id,reason) VALUES ($1,$2,'Fixture')", [asset.id, asset.author_id]))
  const afterWithdrawal = await (await get(listing, '&model=pages&limit=1')).json()
  assert.equal(validateListing(afterWithdrawal), true, ajv.errorsText(validateListing.errors))
  assert.deepEqual(afterWithdrawal.items, [{ pathname: '/zz-following/', title: 'Following page', summary: 'Development fixture' }])
  assert.equal(afterWithdrawal.nextPage, null)
  assert.deepEqual((await (await get(listing, '&model=pages&limit=1&page=2')).json()).items, [])
  assert.deepEqual((await (await get(settings, '')).json()).mainNavigation, [])
  const { docs: [administrator] } = await payload.find({ collection: 'users',
    where: { email: { equals: 'combined-admin@example.test' } } })
  assert.ok(administrator)
  const setSiteStatus = (status: 'active' | 'archived') => payload.update({ collection: 'sites', id: site,
    user: { ...administrator, collection: 'users' }, overrideAccess: false, data: { status } })
  await setSiteStatus('archived')
  try {
    assert.equal((await get(listing, '&model=categories')).status, 404)
    assert.equal((await get(settings, '')).status, 404)
  } finally { await setSiteStatus('active') }
  const started = Date.now()
  const timedOut = await publicResponse(() => publicSnapshot(payload, async ({ db, checkBudget }) => {
    for (let step = 0; step < 3; step++) {
      await checkBudget()
      await db.execute(sql`SELECT pg_sleep(3)`)
    }
  }))
  assert.equal(timedOut.status, 503, 'several short statements must not escape the total public transaction budget')
  assert.match(timedOut.headers.get('cache-control') ?? '', /no-store/)
  assert.ok(Date.now() - started < publicReadBudgetMs + 3000, 'the timed out transaction releases its connection')
  assert.equal((await get(settings, '')).status, 200, 'a later public read can reuse the pool')
  // Work PostgreSQL cannot cancel (storage) must still end the transaction.
  const stalled = await publicResponse(() => publicSnapshot(payload, ({ bounded }) => bounded(new Promise<never>(() => {}))))
  assert.equal(stalled.status, 503)
  await new Promise(resolve => setTimeout(resolve, 1000))
  const open = await payload.db.pool.query(`SELECT count(*)::int AS total FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid() AND state LIKE 'idle in transaction%'`)
  assert.equal(open.rows[0].total, 0, 'a stalled public read must not retain its transaction')
  assert.equal((await get(settings, '')).status, 200)
  console.log('Public listing and settings route handlers passed on PostgreSQL')
} finally {
  if (fixtureOwner !== payload.db.pool) await fixtureOwner.end()
  await payload.destroy()
}
