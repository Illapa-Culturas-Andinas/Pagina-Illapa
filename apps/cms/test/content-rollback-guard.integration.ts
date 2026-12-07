/** A populated MVP cannot always be downgraded without losing governed data.
 * Rehearse the real reverse dependency order atomically and require the explicit
 * backup/refusal guard, rather than dropping an old prerequisite underneath its
 * template/profile/authorization dependents. Neutral full down/up runs separately. */
import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { migrations } from '../src/migrations'
import { assertDisposableDown } from '../src/operations/disposableDatabase'

const payload = await getPayload({ config })
try {
  await assertDisposableDown(payload.db.drizzle)
  const req = await createLocalReq({}, payload)
  const evidence = sql`SELECT collection,document_id,version_id,content_hash FROM editorial_revisions ORDER BY collection,document_id,version_id`
  const before = (await payload.db.drizzle.execute(evidence)).rows
  assert.ok(before.length > 0, 'populated editorial evidence required')
  const applied = new Set((await payload.db.pool.query<{ name: string }>('SELECT name FROM payload_migrations')).rows.map(row => row.name))
  const chain = migrations.filter(item => applied.has(item.name)).reverse()
  assert.equal(chain.length, migrations.length, 'the full candidate schema is installed')
  let attempted = '', refusal = ''
  await assert.rejects(payload.db.drizzle.transaction(async db => {
    // Older content fixtures legitimately have no specialized profile data.
    // Stage one unapproved native draft only inside this rolled-back owner
    // transaction. An explicit unused ID leaves sequences unchanged too.
    const inserted = (await db.execute(sql`INSERT INTO _pages_v
      (id,parent_id,version_site_id,version_title,version_page_kind,version_profile_version,version_profile_data,version__status,latest)
      SELECT (SELECT coalesce(max(id),0)+1 FROM _pages_v),id,site_id,'Disposable rollback guard fixture','generic',1,'{}'::jsonb,'draft',false
      FROM pages ORDER BY id LIMIT 1 RETURNING id`)).rows
    assert.equal(inserted.length, 1, 'a populated page is required for the disposable unapproved draft')
    for (const migration of chain) {
      attempted = migration.name
      await migration.down({ db, req, payload } as never)
    }
    throw new Error('The populated MVP must refuse a downgrade that would discard protected data')
  }), error => {
    let cause: unknown = error
    while (cause instanceof Error && 'cause' in cause && cause.cause instanceof Error) cause = cause.cause
    if (cause instanceof Error && /would discard versioned policy or image data|Profiles, profile policies or category configuration exist|Retained migration evidence exists|restore authorization created after TER-45/.test(cause.message)) {
      refusal = cause.message
      return true
    }
    return false
  })
  assert.deepEqual((await payload.db.drizzle.execute(evidence)).rows, before, 'failed downgrade preserves every approved fingerprint')
  assert.equal((await payload.db.pool.query("SELECT to_regclass('public.template_page_links') IS NOT NULL AND to_regclass('public.route_events') IS NOT NULL AS intact")).rows[0].intact, true,
    'dependent schema removals before the refusal are rolled back too')
  assert.ok(refusal)
  console.log(`Populated MVP downgrade refused data loss atomically at ${attempted}; approved evidence and dependent schema retained`)
} finally { await payload.destroy() }
