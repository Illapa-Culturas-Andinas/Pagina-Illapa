/** TER-46/47 migrations on a database populated BEFORE them (phase 2 of
 * test/ter46-legacy-seed.ts). Disposable databases only; synthetic content.
 *
 *   TER46_PHASE=read       (as illapa_app) every revision approved before the
 *     migrations still verifies with the version-2 digest; every page is a free
 *     page whose public v2 output is the recorded one plus only the additive
 *     composition/instance fields, and whose v1 output is unchanged; no template,
 *     ledger row or promotion was invented.
 *   TER46_PHASE=rehearsal  (as the schema owner, ILLAPA_ALLOW_DESTRUCTIVE_DOWN
 *     and the OID-bound disposable marker) down of TER-46/47 AND of every
 *     migration registered after them, in reverse order, then up again in order,
 *     inside one transaction that is rolled back. The dependents are taken from
 *     the migration index (src/migrations/index.ts), so migrations added later
 *     (capability matrix, review capability, other units) are rehearsed too.
 *     Approved evidence is identical at every step; the composition schema, the
 *     template capability guards and the runtime ACL disappear and come back.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { pageUsage } from '../src/editorial/composition/store'
import { fingerprint, fingerprintAlgorithm, verifiesFingerprint } from '../src/editorial/fingerprint'
import { readPublicPageV2 } from '../src/public/v2'
import { readPublicContent } from '../src/public/v1'
import { migrations } from '../src/migrations'

type Baseline = { revisions: { collection: string; document_id: string; version_id: string; content_hash: string }[]
  pages: { siteId: string; pathname: string; v2: { components: Record<string, unknown>[] } & Record<string, unknown>; v1: unknown }[] }
const phase = process.env.TER46_PHASE
assert.ok(phase === 'read' || phase === 'rehearsal', 'TER46_PHASE must be read or rehearsal')
assert.match(new URL(process.env.DATABASE_URL || '').pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
const baseline = JSON.parse(readFileSync(process.env.TER46_BASELINE ?? '', 'utf8')) as Baseline
assert.ok(baseline.revisions.length > 0 && baseline.pages.length > 0, 'populated baseline required')
const payload = await getPayload({ config })
try {
  const migrated = (await payload.db.pool.query(`SELECT count(*)::integer AS n FROM payload_migrations WHERE name IN ('20261205_232030_ter46_templates', '20261205_233000_ter47_promotions')`)).rows[0].n
  assert.equal(migrated, 2, 'both migrations applied')
  if (phase === 'read') {
    assert.equal(fingerprintAlgorithm, 'illapa-content/2')
    assert.equal((await payload.db.pool.query("SELECT has_function_privilege(current_user,'public.illapa_page_version_usage(text)','EXECUTE') AS allowed")).rows[0].allowed, false,
      'the runtime cannot directly read the privileged native-version projection')
    for (const revision of baseline.revisions) {
      const fields = payload.collections[revision.collection as 'pages'].config.custom?.illapaEditorial?.contentFields
      const native = await payload.findVersions({ collection: revision.collection as 'pages', where: { id: { equals: revision.version_id } }, overrideAccess: true, depth: 0, limit: 1 })
      const version = native.docs[0]?.version as unknown as Record<string, unknown>
      assert.ok(version, `native version ${revision.version_id}`)
      // The migration added NULL/false composition columns to every stored block.
      if (Array.isArray(version.sections)) for (const row of version.sections as Record<string, unknown>[]) {
        assert.equal(row.instanceId ?? null, null); assert.equal(row.slot ?? null, null); assert.equal(row.hidden, false)
      }
      assert.equal(version.template ?? null, null)
      const evidence = (await payload.db.pool.query('SELECT site_id, content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
        [revision.collection, revision.document_id, revision.version_id])).rows[0]
      const site = Number(evidence.site_id)
      const kind = revision.collection === 'site-settings' ? 'site-settings' as const : revision.collection !== 'pages' ? 'taxonomy' as const : undefined
      assert.equal(fingerprint(version, fields, site, kind), revision.content_hash, `digest of ${revision.collection} ${revision.document_id}@${revision.version_id}`)
      // The algorithm column was added without rewriting the row: version 1 by default, verified by its own verifier.
      assert.equal(evidence.fingerprint_algorithm, 'illapa-content/1')
      assert.equal(evidence.content_hash, revision.content_hash, 'evidence row unchanged')
      assert.ok(verifiesFingerprint(version, fields, site, evidence, kind), `verifier of ${revision.collection} ${revision.document_id}@${revision.version_id}`)
      assert.equal(verifiesFingerprint({ ...version, template: 1 }, fields, site, evidence, kind), false, 'composition written later never inherits a version 1 approval')
    }
    for (const page of baseline.pages) {
      const now = await readPublicPageV2(payload, page.siteId, page.pathname) as unknown as Record<string, unknown> & { components: Record<string, unknown>[]; composition: { template: unknown; page: { id: string } } }
      assert.equal(now.composition.template, null, 'existing pages stay free pages')
      for (const component of now.components.slice(1)) assert.equal((component.instance as { origin: string }).origin, 'local')
      const without = <T extends Record<string, unknown>>(value: T, key: string) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))
      const expectedKind = page.v1 ? (page.v1 as { details: { pageKind: string } }).details.pageKind : 'generic'
      assert.ok(['generic', 'institutional'].includes(expectedKind), 'profile expectation comes from the original fixture and frozen v1 DTO')
      assert.deepEqual(now.profile, { key: expectedKind, kind: expectedKind, version: 1, data: {} }, 'D adds only the exact empty built-in profile of the historical page')
      const stripped = { ...without(without(now, 'composition'), 'profile'), components: now.components.map(component => without(component, 'instance')) }
      assert.deepEqual(stripped, page.v2, `public v2 of ${page.siteId}${page.pathname} unchanged apart from additive fields`)
      if (page.v1) assert.deepEqual(await readPublicContent(payload, page.siteId, page.pathname), page.v1, `public v1 of ${page.siteId}${page.pathname} unchanged`)
    }
    for (const table of ['templates', 'template_revisions', 'template_publications', 'template_page_links', 'template_promotions']) {
      assert.equal((await payload.db.pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n, 0, `${table} starts empty`)
    }
    console.log(`TER-46 populated migration: ${baseline.revisions.length} approved digests verify, ${baseline.pages.length} pages unchanged (v2 additive, v1 identical)`)
  } else {
    assert.equal(process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN, 'disposable-only')
    for (const revision of baseline.revisions.filter(row => row.collection === 'pages')) {
      const native = await payload.findVersions({ collection: 'pages', where: { id: { equals: revision.version_id } }, depth: 0, limit: 1 })
      const projection = (await payload.db.pool.query('SELECT illapa_page_version_usage($1) AS usage', [revision.version_id])).rows[0].usage
      assert.deepEqual(projection, pageUsage(native.docs[0].version.sections), 'historical NULL schema versions normalize identically in SQL and composition')
      for (const item of projection.instances) assert.equal(item.schemaVersion, 1)
    }
    const req = await createLocalReq({}, payload)
    const first = migrations.findIndex(item => item.name === '20261205_232030_ter46_templates')
    assert.ok(first >= 0 && migrations[first + 1]?.name === '20261205_233000_ter47_promotions', 'TER-46/47 registered in order')
    const chain = migrations.slice(first)
    const applied = new Set((await payload.db.pool.query<{ name: string }>('SELECT name FROM payload_migrations')).rows.map(row => row.name))
    assert.deepEqual(chain.filter(item => !applied.has(item.name)).map(item => item.name), [], 'the whole chain is applied before the rehearsal')
    const rollback = new Error('End disposable rehearsal')
    await assert.rejects(payload.db.drizzle.transaction(async db => {
      const evidence = sql`SELECT collection, document_id, version_id, content_hash FROM editorial_revisions ORDER BY collection, document_id, version_id`
      const before = (await db.execute(evidence)).rows
      const scalar = async (query: ReturnType<typeof sql>) => Object.values((await db.execute<Record<string, unknown>>(query)).rows[0])[0]
      // Guards and ACL the chain installs (template evidence, capability matrix, review capability).
      const guards = () => scalar(sql`SELECT count(*)::integer FROM pg_trigger WHERE tgname = 'illapa_template_capability' AND NOT tgisinternal`)
      const runtimeACL = () => scalar(sql`SELECT CASE WHEN to_regclass('public.template_publications') IS NULL THEN NULL ELSE jsonb_build_object(
        'publicationsUpdate', has_table_privilege('illapa_app', 'template_publications', 'UPDATE'),
        'publicationsDelete', has_table_privilege('illapa_app', 'template_publications', 'DELETE'),
        'promotionsDelete', has_table_privilege('illapa_app', 'template_promotions', 'DELETE'),
        'revisionsUpdate', has_table_privilege('illapa_app', 'template_revisions', 'UPDATE'),
        'eventsDelete', has_table_privilege('illapa_app', 'template_events', 'DELETE'),
        'resourcesDelete', has_table_privilege('illapa_app', 'template_resources', 'DELETE'),
        'eventsSequence', has_sequence_privilege('illapa_app', pg_get_serial_sequence('template_events', 'id'), 'USAGE'),
        'publicationsInsert', has_table_privilege('illapa_app', 'template_publications', 'INSERT')) END`)
      const reviewMapping = async () => {
        // PostgreSQL resolves function names when parsing a statement, even in
        // a CASE branch that would not execute after down removed the function.
        if (!await scalar(sql`SELECT to_regprocedure('public.illapa_template_capability_for(text)') IS NOT NULL`)) return null
        return scalar(sql`SELECT illapa_template_capability_for('approve')`)
      }
      const installed = { guards: await guards(), acl: await runtimeACL(), approve: await reviewMapping(),
        review: await scalar(sql`SELECT count(*)::integer FROM authorization_capability_catalog WHERE capability = 'templates.review'`) }
      assert.deepEqual(installed, { guards: 2, approve: 'templates.review', review: 1, acl: { publicationsUpdate: false, publicationsDelete: false, promotionsDelete: false,
        revisionsUpdate: false, eventsDelete: false, resourcesDelete: false, eventsSequence: false, publicationsInsert: true } }, 'guards and ACL before the rehearsal')
      for (const item of [...chain].reverse()) await item.down({ db, req, payload } as never)
      assert.equal(await scalar(sql`SELECT to_regclass('public.template_publications') IS NULL AND to_regclass('public.templates') IS NULL`), true)
      assert.equal(await scalar(sql`SELECT count(*)::integer FROM information_schema.columns WHERE table_name LIKE '%pages%' AND column_name IN ('instance_id', 'slot', 'placement', 'anchor', 'hidden', 'template_id', 'version_template_id')`), 0)
      assert.equal(await scalar(sql`SELECT count(*)::integer FROM information_schema.columns WHERE table_name = 'editorial_revisions' AND column_name = 'fingerprint_algorithm'`), 0)
      assert.deepEqual({ guards: await guards(), acl: await runtimeACL(), approve: await reviewMapping() }, { guards: 0, acl: null, approve: null }, 'down removes the guards')
      assert.deepEqual((await db.execute(evidence)).rows, before, 'down keeps every approved revision')
      for (const item of chain) await item.up({ db, req, payload } as never)
      assert.equal(await scalar(sql`SELECT count(*)::integer FROM information_schema.columns WHERE table_name LIKE '%pages%blocks%' AND column_name = 'hidden'`), 28)
      assert.deepEqual((await db.execute(evidence)).rows, before, 'up keeps every approved revision')
      assert.deepEqual({ guards: await guards(), acl: await runtimeACL(), approve: await reviewMapping(),
        review: await scalar(sql`SELECT count(*)::integer FROM authorization_capability_catalog WHERE capability = 'templates.review'`) }, installed,
        'up restores the capability guards and the runtime ACL')
      // The privilege matrix can be re-applied without re-granting template evidence.
      await db.execute(sql`SELECT illapa_apply_privileges()`)
      assert.deepEqual(await runtimeACL(), installed.acl, 'illapa_apply_privileges() keeps the revocations')
      assert.equal(await scalar(sql`SELECT count(*)::integer FROM editorial_revisions WHERE fingerprint_algorithm <> 'illapa-content/1'`), 0, 'existing revisions read as version 1')
      throw rollback
    }), error => error === rollback)
    console.log(`TER-46/47 down/up rehearsal on the populated clone passed (rolled back): ${chain.map(item => item.name).join(', ')}`)
  }
} finally {
  await payload.destroy()
}
