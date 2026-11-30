import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { editorialFields } from '../src/collections/content/fields'
import { legacyTermSlugCounts } from '../src/collections/taxonomy/adoption'
import { editorialCommand, fingerprint } from '../src/editorial/workflow'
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
  // Reconstruct a pre-migration native draft and its approval without changing any existing evidence.
  const pool = payload.db.pool
  const id = String(original.id)
  const native = (await pool.query<{ id: number; version_site_id: number }>(`
    INSERT INTO _categories_v(parent_id,version_site_id,version_title,version_created_at,version_updated_at,version__status,latest)
    SELECT id,site_id,title,created_at,updated_at,'draft',true FROM categories WHERE id=$1 RETURNING id,version_site_id`, [id])).rows[0]
  const version = String(native.id)
  const snapshot = async () => (await payload.findVersionByID({ collection: 'categories', id: version, depth: 0 })).version
  const historical = await snapshot()
  const hash = fingerprint(historical, ['title', 'description', 'parent'], native.version_site_id)
  await pool.query(`INSERT INTO editorial_revisions(collection,document_id,version_id,author_id,site_id,content_hash)
    VALUES ('categories',$1,$2,$3,$4,$5)`, [id, version, editor.id, native.version_site_id, hash])
  await pool.query("UPDATE editorial_resources SET state='in-review',version_id=$1,author_id=$2 WHERE collection='categories' AND document_id=$3",
    [version, editor.id, id])
  await assert.rejects(() => call(reviewer, 'approve', id, version), /slug normalizado/)
  await pool.query("UPDATE editorial_resources SET state='approved' WHERE collection='categories' AND document_id=$1", [id])
  // The ledger trigger re-derives state from events: record the legacy submission
  // (with the policy current for the site) before its approval.
  await pool.query(`INSERT INTO editorial_events(collection,document_id,version_id,actor_id,action,policy_id) VALUES('categories',$1,$2,$3,'submit',
    (SELECT p.id FROM editorial_policies p JOIN sites s ON s.site_id=p.site_key WHERE s.id=$4 AND p.model::text='categories' ORDER BY p.revision DESC LIMIT 1))`,
  [id, version, editor.id, native.version_site_id])
  await pool.query("INSERT INTO editorial_events(collection,document_id,version_id,actor_id,action) VALUES('categories',$1,$2,$3,'approve')",
    [id, version, reviewer.id])
  await assert.rejects(() => call(publisher, 'publish', id, version), /slug normalizado/)
  assert.deepEqual((await pool.query("SELECT action FROM editorial_events WHERE collection='categories' AND document_id=$1 AND version_id=$2 ORDER BY id", [id, version])).rows.map(row => row.action), ['submit', 'approve'])
  assert.equal((await pool.query("SELECT slug FROM taxonomy_slug_claims WHERE collection='categories' AND document_id=$1", [id])).rowCount, 0)
  assert.equal((await pool.query('SELECT slug FROM categories WHERE id=$1', [id])).rows[0].slug, null)

  // Exercise both lifecycle dispositions and a broken owner inside a rolled-back transaction.
  await assert.rejects(payload.db.drizzle.transaction(async tx => {
    for (const [status, disposition] of [['active', 'adopt'], ['draft', 'defer-publication'], ['archived', 'retain-archived']] as const) {
      await tx.execute(sql`UPDATE sites SET status=${status} WHERE id=${native.version_site_id}`)
      const rows = await legacyTermSlugCounts(tx)
      assert.equal(rows.find(row => row.siteId === 'ter10-en' && row.collection === 'categories')?.disposition, disposition)
    }
    await tx.execute(sql`INSERT INTO tags(site_id,title,_status) VALUES (NULL,'Unassigned','published')`)
    const orphan = (await legacyTermSlugCounts(tx)).find(row => row.siteId === null && row.collection === 'tags')
    assert.equal(orphan?.integrityErrorCount, 1)
    assert.equal(orphan?.disposition, 'investigate-integrity')
    tx.rollback()
  }), /Rollback/)

  const slug = `adopted-root-${original.id}`
  const edited = await call(editor, 'edit', id, version, { slug })
  assert.notEqual(edited.version, version)
  await assert.rejects(() => call(publisher, 'publish', edited.id, edited.version), /approval/)
  await call(editor, 'submit', edited.id, edited.version)
  await call(reviewer, 'approve', edited.id, edited.version)
  await call(publisher, 'publish', edited.id, edited.version)

  const after = await legacyTermSlugCounts(payload.db.drizzle)
  assert.equal(after.find(row => row.siteId === 'ter10-en' && row.collection === 'categories')?.missingSlugCount, before - 1)
  assert.equal((await payload.db.pool.query('SELECT slug FROM categories WHERE id=$1', [original.id])).rows[0].slug, slug)
  assert.equal((await payload.db.pool.query('SELECT published FROM taxonomy_slug_claims WHERE collection=$1 AND document_id=$2 AND slug=$3',
    ['categories', String(original.id), slug])).rows[0].published, true)
  await assert.rejects(payload.db.drizzle.transaction(async tx => {
    await tx.execute(sql`DELETE FROM taxonomy_slug_claims WHERE collection='categories' AND document_id=${id}`)
    const rows = await legacyTermSlugCounts(tx)
    const row = rows.find(row => row.siteId === 'ter10-en' && row.collection === 'categories')
    assert.ok(row)
    assert.equal(row.integrityErrorCount, 1)
    assert.equal(row.disposition, 'investigate-integrity')
    tx.rollback()
  }), /Rollback/)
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
  assert.deepEqual(await snapshot(), historical)
  assert.equal((await pool.query("SELECT content_hash FROM editorial_revisions WHERE collection='categories' AND document_id=$1 AND version_id=$2", [id, version])).rows[0].content_hash, hash)
  console.log('Taxonomy legacy adoption: populated migration detects null slugs; authorized edit/review/publication resolves one without changing approved history')
} finally {
  await payload.destroy()
}
