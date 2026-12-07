import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { down, up } from '../src/migrations/20261209_010000_component_governance'
import { down as usageDown, up as usageUp } from '../src/migrations/20261209_020000_composition_usage_version'
import { readPublicPageV2 } from '../src/public/v2'
import { readPublicContent } from '../src/public/v1'
import { verifiesFingerprint } from '../src/editorial/fingerprint'

const url = new URL(process.env.DATABASE_URL ?? '')
assert.equal(url.username, 'illapa_owner')
assert.match(url.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
const payload = await getPayload({ config })
try {
  const req = await createLocalReq({}, payload)
  if (process.env.E_BASELINE) {
    const baseline = JSON.parse(readFileSync(process.env.E_BASELINE, 'utf8')) as { revisions: { collection: 'pages'; document_id: string; version_id: string; content_hash: string }[];
      pages: { siteId: string; pathname: string; v1: unknown; v2: Record<string, unknown> }[] }
    for (const revision of baseline.revisions) {
      const proof = (await payload.db.pool.query('SELECT site_id,content_hash,fingerprint_algorithm FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id=$3', [revision.collection, revision.document_id, revision.version_id])).rows[0]
      assert.equal(proof.content_hash, revision.content_hash)
      const native = (await payload.findVersions({ collection: revision.collection, where: { id: { equals: revision.version_id } }, depth: 0, limit: 1 })).docs[0]
      assert.ok(verifiesFingerprint(native.version, payload.collections[revision.collection].config.custom?.illapaEditorial?.contentFields, Number(proof.site_id), proof))
    }
    for (const page of baseline.pages) {
      if (page.v1 === null) await assert.rejects(readPublicContent(payload, page.siteId, page.pathname), { status: 404 })
      else assert.deepEqual(await readPublicContent(payload, page.siteId, page.pathname), page.v1)
      const result = await readPublicPageV2(payload, page.siteId, page.pathname)
      for (const component of result.components) if (component.instance) delete component.instance.schemaVersion
      assert.deepEqual(result, page.v2)
    }
    console.log(`E populated forward migration preserved ${baseline.revisions.length} historical fingerprints and ${baseline.pages.length} v1/v2 responses`)
  }
  const before = (await payload.db.pool.query('SELECT collection,document_id,version_id,content_hash FROM editorial_revisions ORDER BY collection,document_id,version_id')).rows
  assert.ok(before.length > 0, 'populated database required')
  const protectedData = (await payload.db.pool.query("SELECT count(*)::integer AS total FROM _pages_v_blocks_governed_image WHERE source IS NOT NULL OR external_url IS NOT NULL")).rows[0].total > 0
  const rollback = new Error('Successful disposable rehearsal ends here')
  const causeIncludes = (error: unknown, value: string): boolean => error instanceof Error && (error.message.includes(value) || 'cause' in error && causeIncludes(error.cause, value))
  await assert.rejects(payload.db.drizzle.transaction(async db => {
    await usageDown({ db, req, payload } as never)
    await down({ db, req, payload } as never)
    assert.equal((await db.execute(sql`SELECT to_regtype('public.enum_component_image_source') IS NULL AS absent`)).rows[0].absent, true)
    await up({ db, req, payload } as never)
    await usageUp({ db, req, payload } as never)
    const columns = (await db.execute(sql`SELECT count(*)::integer AS n FROM information_schema.columns WHERE column_name='schema_version'
      AND (table_name LIKE 'pages_blocks_%' OR table_name LIKE '\\_pages\\_v\\_blocks\\_%')`)).rows[0].n
    assert.equal(columns, 28)
    throw rollback
  }), error => protectedData ? causeIncludes(error, 'would discard versioned policy or image data') : error === rollback)
  assert.deepEqual((await payload.db.pool.query('SELECT collection,document_id,version_id,content_hash FROM editorial_revisions ORDER BY collection,document_id,version_id')).rows, before)
  assert.equal((await payload.db.pool.query("SELECT count(*)::integer AS n FROM information_schema.columns WHERE table_name='_pages_v_blocks_governed_image' AND column_name='source'")).rows[0].n, 1)
  console.log(protectedData ? 'E populated rollback refused data loss atomically; exact evidence and schema preserved' : 'E neutral populated down/up passed inside rollback; exact evidence preserved')
} finally { await payload.destroy() }
