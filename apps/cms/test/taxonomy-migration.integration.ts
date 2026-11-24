import assert from 'node:assert/strict'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { editorialFields } from '../src/collections/content/fields'
import { legacyTermSlugCounts } from '../src/collections/taxonomy/adoption'
import { editorialCommand } from '../src/editorial/workflow'
import { assertDisposableDown } from '../src/operations/disposableDatabase'
import { down, up } from '../src/migrations/20261124_120000_taxonomy_admin'

// content-recovery.sh invokes this only on its OID-bound disposable clone.
const payload = await getPayload({ config })
try {
  await assertDisposableDown(payload.db.drizzle)
  const req = await createLocalReq({}, payload)
  const original = (await payload.db.pool.query<{ id: number; version_id: string; content_hash: string }>(`
    SELECT c.id, e.version_id, r.content_hash FROM categories c
    JOIN editorial_resources e ON e.collection='categories' AND e.document_id=c.id::text
    JOIN editorial_revisions r ON r.collection=e.collection AND r.document_id=e.document_id AND r.version_id=e.version_id
    JOIN sites s ON s.id=c.site_id
    WHERE s.site_id='ter10-en' AND c.title='Root' AND c._status='published'
    ORDER BY c.id LIMIT 1`)).rows[0]
  assert.ok(original, 'populated legacy category required')

  await down({ db: payload.db.drizzle, payload, req })
  await up({ db: payload.db.drizzle, payload, req })
  const counts = await legacyTermSlugCounts(payload.db.drizzle)
  const before = counts.find(row => row.siteId === 'ter10-en' && row.collection === 'categories')?.missingSlugCount ?? 0
  assert.ok(before > 0, 'preexisting published terms must be visible to the adoption gate')
  assert.equal((await payload.db.pool.query('SELECT slug FROM categories WHERE id=$1', [original.id])).rows[0].slug, null)
  assert.equal((await payload.db.pool.query('SELECT content_hash FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id=$3',
    ['categories', String(original.id), original.version_id])).rows[0].content_hash, original.content_hash,
    'migration must retain the approved native version digest')

  const actor = async (role: string) => {
    const account = (await payload.find({ collection: 'users', where: { email: { equals: `ter10-${role}@example.test` } }, limit: 1 })).docs[0]
    assert.ok(account)
    return { ...account, collection: 'users' as const }
  }
  const [editor, reviewer, publisher] = await Promise.all([actor('editor'), actor('reviewer'), actor('publisher')])
  const fields = editorialFields('categories').map(field => 'name' in field ? field.name : '')
  const call = async (user: typeof editor, action: string, id: string, version: string, content?: object) =>
    editorialCommand(await createLocalReq({ user }, payload), 'categories', fields,
      { action, id, expectedVersion: version, ...(content ? { content } : {}) })
  const slug = `adopted-root-${original.id}`
  const edited = await call(editor, 'edit', String(original.id), original.version_id, { slug })
  await call(editor, 'submit', edited.id, edited.version)
  await call(reviewer, 'approve', edited.id, edited.version)
  await call(publisher, 'publish', edited.id, edited.version)

  const after = await legacyTermSlugCounts(payload.db.drizzle)
  assert.equal(after.find(row => row.siteId === 'ter10-en' && row.collection === 'categories')?.missingSlugCount, before - 1)
  assert.equal((await payload.db.pool.query('SELECT slug FROM categories WHERE id=$1', [original.id])).rows[0].slug, slug)
  assert.equal((await payload.db.pool.query('SELECT published FROM taxonomy_slug_claims WHERE collection=$1 AND document_id=$2 AND slug=$3',
    ['categories', String(original.id), slug])).rows[0].published, true)
  const nextSlug = `${slug}-revised`
  const revised = await call(editor, 'edit', edited.id, edited.version, { slug: nextSlug })
  assert.notEqual(revised.version, edited.version)
  const claims = (await payload.db.pool.query<{ slug: string; published: boolean }>(
    'SELECT slug,published FROM taxonomy_slug_claims WHERE collection=$1 AND document_id=$2 ORDER BY slug',
    ['categories', String(original.id)])).rows
  assert.deepEqual(claims, [{ slug, published: true }, { slug: nextSlug, published: false }],
    'editing a migrated term must retain its approved slug until the new version is published')
  const site = (await payload.db.pool.query<{ site_id: number }>('SELECT site_id FROM categories WHERE id=$1', [original.id])).rows[0].site_id
  await assert.rejects(async () => editorialCommand(await createLocalReq({ user: editor }, payload), 'categories', fields,
    { action: 'create', siteId: 'ter10-en', content: { title: 'Collision', slug } }), /slug ya existe/)
  assert.equal((await payload.db.pool.query('SELECT site_id FROM taxonomy_slug_claims WHERE collection=$1 AND slug=$2',
    ['categories', slug])).rows[0].site_id, site)
  assert.equal((await payload.db.pool.query("SELECT count(*)::integer AS n FROM route_claims WHERE collection='categories'")).rows[0].n, 0)
  assert.equal((await payload.db.pool.query('SELECT content_hash FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id=$3',
    ['categories', String(original.id), original.version_id])).rows[0].content_hash, original.content_hash)
  console.log('Taxonomy legacy adoption: populated migration detects null slugs; authorized edit/review/publication resolves one without changing approved history')
} finally {
  await payload.destroy()
}
