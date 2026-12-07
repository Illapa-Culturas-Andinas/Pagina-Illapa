import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { down, up } from '../src/migrations/20261209_020000_composition_usage_version'
import { pageUsage } from '../src/editorial/composition/store'

const url = new URL(process.env.DATABASE_URL ?? '')
assert.equal(url.username, 'illapa_owner')
assert.match(url.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
const payload = await getPayload({ config })
try {
  const links = (await payload.db.pool.query('SELECT page_id,slot,version_id,usage FROM template_page_links ORDER BY page_id,slot')).rows
  assert.ok(links.length > 0, 'a populated template ledger is required')
  for (const link of links) {
    const native = await payload.findVersions({ collection: 'pages', where: { id: { equals: link.version_id } }, depth: 0, limit: 1 })
    assert.deepEqual(link.usage, pageUsage(native.docs[0].version.sections), 'the SQL index equals the native-version TypeScript projection')
  }
  const req = await createLocalReq({}, payload)
  const rollback = new Error('End usage migration rehearsal')
  await assert.rejects(payload.db.drizzle.transaction(async db => {
    const scalar = async (query: ReturnType<typeof sql>) => Object.values((await db.execute<Record<string, unknown>>(query)).rows[0])[0]
    const evidence = sql`SELECT collection,document_id,version_id,content_hash FROM editorial_revisions ORDER BY collection,document_id,version_id`
    const baseline = (await db.execute(evidence)).rows
    const security = sql`SELECT proowner,proacl,prosecdef,proconfig FROM pg_proc WHERE oid='public.illapa_page_version_usage(text)'::regprocedure`
    const acl = (await db.execute(security)).rows
    assert.deepEqual(acl[0].proconfig, ['search_path=pg_catalog, public, pg_temp'], 'temporary relations cannot shadow trusted catalog or public relations')
    const guards = sql`SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid='public.template_page_links'::regclass ORDER BY tgname`
    const triggers = (await db.execute(guards)).rows
    const versions = sql`SELECT id,md5(row_to_json(v)::text) AS hash FROM _pages_v v ORDER BY id`
    const originals = (await db.execute(versions)).rows
    await down({ db, req, payload } as never)
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM template_page_links l CROSS JOIN LATERAL jsonb_array_elements(l.usage->'instances') i(item) WHERE i.item ? 'schemaVersion'`), 0)
    const historical = (await db.execute(sql`SELECT page_id,slot,version_id,usage FROM template_page_links ORDER BY page_id,slot`)).rows
    assert.ok(historical.length > 0, 'downgrade keeps the populated legacy ledger')
    await up({ db, req, payload } as never)
    assert.deepEqual((await db.execute(sql`SELECT page_id,slot,version_id,usage FROM template_page_links ORDER BY page_id,slot`)).rows, links, 'up reconstructs all historical and new v1 usage without changing identities')
    assert.deepEqual((await db.execute(evidence)).rows, baseline, 'approved fingerprints stay exact')
    assert.deepEqual((await db.execute(versions)).rows, originals, 'native page versions stay exact')
    assert.deepEqual((await db.execute(security)).rows, acl, 'owner, execution privileges and search_path stay exact')
    assert.deepEqual((await db.execute(guards)).rows, triggers, 'all ledger triggers remain enabled')
    // A preexisting corrupt ledger must abort before upgrading its representation.
    await down({ db, req, payload } as never)
    await db.execute(sql`UPDATE template_page_links SET usage='{"instances":[]}'::jsonb WHERE page_id=${links[0].page_id} AND slot=${links[0].slot}`)
    await assert.rejects(up({ db, req, payload } as never), error => {
      let cause: unknown = error
      while (cause instanceof Error) {
        if (cause.message.includes('Composition usage must match')) return true
        cause = 'cause' in cause ? cause.cause : undefined
      }
      return false
    })
    throw rollback
  }), error => error === rollback)
  assert.deepEqual((await payload.db.pool.query('SELECT page_id,slot,version_id,usage FROM template_page_links ORDER BY page_id,slot')).rows, links)
  console.log('Composition usage populated migration: SQL/TS version equivalence, legacy down/up, immutable evidence, ACL/triggers and corrupt-index refusal passed')
} finally { await payload.destroy() }
