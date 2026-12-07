import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type CollectionSlug } from 'payload'
import config from './editorial.config'
import { fixtureOwnerPool, ownerFixture } from './owner-fixture'
import { editorialCommand, fingerprint } from '../src/editorial/workflow'
import { PublicReadError, readConfiguredPublicContent, readPublicContent } from '../src/public/v1'
import { down, up } from './travel-resources-route-migration'
import { isTravelResourceV1 } from './travel-resources-public'

assert.equal(process.env.CMS_TEST_PUBLIC_TRAVEL_RESOURCES, '1')
const rest = process.env.CMS_TEST_REST_URL
const privateRest = process.env.CMS_TEST_PRIVATE_REST_URL
assert.ok(rest && privateRest)
const payload = await getPayload({ config })
const pool = payload.db.pool
const fixtureOwner = fixtureOwnerPool(payload)
const slug = 'travel-resources' as CollectionSlug
const path = '/travel-resources/'
const siteId = 'combined-first'
const foreignSiteId = 'combined-second'
const read = (site = siteId) => readConfiguredPublicContent(payload, site, path)
const http = (site = siteId, pathname = path, origin = rest) =>
  fetch(`${origin}/public/v1/content?${new URLSearchParams({ siteId: site, pathname })}`)
const status = (code: number) => (error: unknown) => error instanceof PublicReadError && error.status === code

try {
  assert.match((await pool.query('SHOW server_version')).rows[0].server_version, /^17\./)
  const constraint = async () => (await pool.query(`SELECT pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE conrelid='route_claims'::regclass AND conname='route_claims_collection_check'`)).rows[0].definition
  assert.doesNotMatch(await constraint(), /travel-resources/)
  await up(fixtureOwner)
  assert.match(await constraint(), /travel-resources/)
  await down(fixtureOwner)
  assert.doesNotMatch(await constraint(), /travel-resources/)
  await up(fixtureOwner)
  await fixtureOwner.query('SELECT illapa_apply_privileges()')

  // The composed policy test seeds these disposable principals and taxonomy.
  const user = async (role: string) => {
    const { docs: [account] } = await payload.find({ collection: 'users', where: { email: { equals: `combined-${role}@example.test` } } })
    assert.ok(account)
    return { ...account, collection: 'users' as const }
  }
  const [editor, reviewer, publisher] = await Promise.all([user('editor'), user('reviewer'), user('publisher')])
  const first = (await pool.query('SELECT id FROM sites WHERE site_id=$1', [siteId])).rows[0].id
  const second = (await pool.query('SELECT id FROM sites WHERE site_id=$1', [foreignSiteId])).rows[0].id
  const category = (await pool.query("SELECT id FROM categories WHERE title='Private category' AND site_id=$1", [first])).rows[0].id
  const foreignCategory = (await pool.query('SELECT id FROM categories WHERE site_id=$1', [second])).rows[0].id
  const tag = (await pool.query('SELECT id FROM tags WHERE site_id=$1', [first])).rows[0].id
  const call = async (actor: typeof editor, collection: CollectionSlug, input: object) =>
    editorialCommand(await createLocalReq({ user: actor }, payload), collection,
      payload.collections[collection].config.custom?.illapaEditorial.contentFields, input)
  const step = (action: string, doc: { id: string; version: string }) => ({ action, id: doc.id, expectedVersion: doc.version })
  const publish = async (collection: CollectionSlug, doc: { id: string; version: string }) => {
    await call(editor, collection, step('submit', doc))
    await call(reviewer, collection, step('approve', doc))
    await call(publisher, collection, step('publish', doc))
  }
  const tagVersion = (await pool.query("SELECT version_id FROM editorial_resources WHERE collection='tags' AND document_id=$1", [String(tag)])).rows[0].version_id
  await publish('tags', { id: String(tag), version: tagVersion })

  // TER-34: reviewed media rows are fabricated as the schema owner (ownerFixture).
  const media = async (site: number, variant: 'original' | 'document') => Number(await ownerFixture(fixtureOwner, async client => (await client.query(`INSERT INTO media
    (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
    VALUES ($1,'Fixture','Test','Fixture evidence',$2,'published',$3,$4::jsonb) RETURNING id`,
  [site, randomUUID(), editor.id, JSON.stringify({ [variant]: 'fixture-private-object' })])).rows[0].id))
  const image = await media(first, 'original')
  await fixtureOwner.query("INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES ($1,'en','Current image','Current alt')", [image])
  const pdf = await media(first, 'document')
  const foreignImage = await media(second, 'original')
  const text = { type: 'text', version: 1, text: 'Fixture prose', format: 0, detail: 0, mode: 'normal', style: '' }
  const paragraph = { type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [text] }
  const body = { root: { ...paragraph, type: 'root', children: [paragraph] } }
  const sections = (asset: number) => [{ blockType: 'prose', heading: 'Notes', body }, { blockType: 'governed-image', heading: 'Photo', image: asset }]
  const content = { title: 'Public fixture resource', pathname: path, category, tag, sections: sections(image) }
  const create = (changes: object) => call(editor, slug, { action: 'create', siteId, content: { ...content, ...changes } })
  await assert.rejects(() => create({ category: foreignCategory }))
  await assert.rejects(() => create({ sections: sections(foreignImage) }))
  await assert.rejects(() => create({ sections: sections(pdf) }))
  await assert.rejects(() => create({ pathname: '/' }))

  const doc = await create({})
  assert.equal((await http()).status, 404)
  await assert.rejects(() => read(), status(404))
  await publish(slug, doc)
  assert.equal((await http(siteId, path, privateRest)).status, 404)
  const result = await read()
  assert.ok(isTravelResourceV1(result))
  const imageSection = result.sections[1]
  assert.equal(imageSection.type, 'governed-image')
  if (imageSection.type !== 'governed-image') throw new Error('Expected governed image')
  const urls = imageSection.image.urls
  assert.ok(urls)
  const cardURL = new URL(urls.card, rest)
  const generation = cardURL.searchParams.get('generation')
  assert.match(generation ?? '', /^[a-f0-9]{32}$/)
  const imageURL = (variant: 'original' | 'card' | 'hero') => '/public/v1/image?' + new URLSearchParams({
    siteId, pathname: path, section: '1', variant, generation: generation!,
  })
  assert.deepEqual(result, {
    schemaVersion: 1, collection: 'travel-resources', siteId, pathname: path,
    indexIntent: 'noindex', title: content.title, category: 'Private category', tag: 'Private tag',
    sections: [
      { type: 'prose', heading: 'Notes', body: { type: 'root', children: [
        { type: 'paragraph', children: [{ type: 'text', text: 'Fixture prose', format: 0 }] },
      ] } },
      { type: 'governed-image', heading: 'Photo', image: { title: 'Current image', alt: 'Current alt', urls: {
        original: imageURL('original'), card: imageURL('card'), hero: imageURL('hero'),
      } } },
    ],
  })
  assert.equal(isTravelResourceV1({ ...result, url: '/private/fixture.pdf' }), false)
  const response = await http()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.deepEqual(await response.json(), result)
  assert.equal((await http(foreignSiteId)).status, 404)
  await assert.rejects(() => read(foreignSiteId), status(404))
  await assert.rejects(() => readPublicContent(payload, siteId, path), status(404))
  await assert.rejects(() => payload.findByID({ collection: slug, id: doc.id, overrideAccess: false }), /./)
  assert.equal((await fetch(`${rest}/api/travel-resources/${doc.id}`)).ok, false)

  const evidence = (await pool.query(`SELECT e.version_id,r.content_hash FROM route_events e
    JOIN editorial_revisions r USING (collection, document_id, version_id, site_id)
    WHERE e.collection=$1 AND e.document_id=$2`, [slug, doc.id])).rows[0]
  assert.equal(evidence.version_id, doc.version)
  const snapshot = (await payload.findVersions({ collection: slug, where: { id: { equals: doc.version } }, depth: 0 })).docs[0].version
  const fields = payload.collections[slug].config.custom?.illapaEditorial.contentFields
  assert.equal(fingerprint(snapshot, fields, first), evidence.content_hash)
  await call(editor, slug, { ...step('edit', doc), content: { title: 'Unpublished change' } })
  assert.deepEqual(await read(), result)
  assert.deepEqual(await (await http()).json(), result)
  const unsupportedPath = '/travel-resources-unsupported/'
  const unsupported = await create({ pathname: unsupportedPath, sections: [{ blockType: 'fixture-unsupported', heading: 'Unsupported', body }] })
  await publish(slug, unsupported)
  await assert.rejects(() => readConfiguredPublicContent(payload, siteId, unsupportedPath), status(503))
  assert.equal((await http(siteId, unsupportedPath)).status, 503)
  await assert.rejects(() => down(fixtureOwner), (error: unknown) =>
    error instanceof Error && error.message === 'Public travel resource route evidence prevents rollback')
  assert.match(await constraint(), /travel-resources/)

  await ownerFixture(fixtureOwner, client => client.query('INSERT INTO media_withdrawals (media_id,actor_id,reason) VALUES ($1,$2,$3)', [image, publisher.id, 'Fixture withdrawal']))
  await assert.rejects(() => read(), status(404))
  assert.equal((await http()).status, 404)
  console.log('Public travel resources fixture passed REST, Local API and PostgreSQL assertions')
} finally {
  if (fixtureOwner !== pool) await fixtureOwner.end()
  await payload.destroy()
}
