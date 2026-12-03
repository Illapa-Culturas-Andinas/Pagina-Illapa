/** TER-34 · The runtime role keeps working across migrate:down/up of
 * 20261202_120000_identity_attestation and 20261127_100001_db_authority (P2-1). Driven by .github/scripts/authority-down-up.sh
 * on a disposable clone; this file only performs legitimate writes as illapa_app
 * through the Local API: administrators, sites, memberships (whose audit trigger
 * runs as the caller once the migration is reverted), declarative definitions,
 * exposures, records and their workflow, and a routed TER-10 publication.
 *   AUTHORITY_PHASE=down  schema without the authority migration
 *   AUTHORITY_PHASE=up    schema with both: the same writes, attested, and an
 *                         unattested coherent decision or account is refused.
 *   AUTHORITY_PHASE=restored  as up, on a clone restored from a backup (TER-33)
 *                         once the owner reinstalled the attestation key.
 * Synthetic data only; refuses anything but a marked disposable database.
 */
import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { declarativeCommand } from '../src/declarative/publication'
import { editorialCommand } from '../src/editorial/workflow'
import { editorialFields } from '../src/collections/content/fields'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const phase = process.env.AUTHORITY_PHASE
assert.ok(phase === 'down' || phase === 'up' || phase === 'restored', 'AUTHORITY_PHASE must be down, up or restored')
const database = new URL(process.env.DATABASE_URL || '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'runs as the runtime role')
assert.match(database.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable clone required')

const payload = await getPayload({ config })
const stamp = `${phase}${Date.now().toString(36)}`
const password = 'authority-down-disposable-password'
try {
  const migrated = (await payload.db.pool.query(`SELECT count(*)::integer AS n FROM payload_migrations
    WHERE name IN ('20261127_100001_db_authority', '20261202_120000_identity_attestation')`)).rows[0].n
  assert.equal(migrated, phase === 'down' ? 0 : 2, `schema is ${phase}`)
  const [existing] = (await payload.db.pool.query(`SELECT id FROM users WHERE role = 'administrator' ORDER BY id LIMIT 1`)).rows as { id: number }[]
  const seedDoc = existing ? await payload.findByID({ collection: 'users', id: existing.id, overrideAccess: true, depth: 0 })
    : await provisionAdministrator(payload, `authority-seed-${stamp}@example.test`, password)
  const seed = { ...seedDoc, collection: 'users' } as TypedUser
  const person = async (name: string, role: 'member' | 'administrator' = 'member') => ({ ...await payload.create({ collection: 'users', user: seed,
    overrideAccess: false, data: { email: `authority-${name}-${stamp}@example.test`, password, role } }), collection: 'users' }) as TypedUser
  const admin = await person('admin', 'administrator'), editor = await person('editor'), reviewer = await person('reviewer'), publisher = await person('publisher')
  const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: `authority-${stamp}`, name: 'Authority down/up', primaryLocale: 'en', market: 'global', status: 'active' } })
  for (const [whom, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: whom.id, site: site.id, role } })
  }
  // Declarative: definition, exposure by an independent administrator, record, workflow.
  const definition = await payload.create({ collection: 'declarative-definitions', user: admin, overrideAccess: false, data: { site: site.id, key: 'guide',
    version: 1, label: 'Guide', attributes: [{ key: 'title', label: 'Title', type: 'text', required: true, isPublic: true }] } as never })
  await payload.create({ collection: 'declarative-exposures', user: seed, overrideAccess: false,
    data: { definition: definition.id, decision: 'enable', reason: 'Down/up rehearsal' } as never })
  const record = await payload.create({ collection: 'declarative-entries', user: editor, overrideAccess: false,
    data: { definition: definition.id, values: { title: 'Guide' } } as never }) as unknown as { id: number }
  for (const [whom, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) {
    await declarativeCommand(await createLocalReq({ user: whom }, payload), { action, id: record.id, expectedRevision: 1 })
  }
  // TER-10: a routed destination through the editorial command.
  const fields = editorialFields('destinations').map(field => 'name' in field ? field.name : '')
  const call = async (whom: TypedUser, input: object) => editorialCommand(await createLocalReq({ user: whom }, payload), 'destinations', fields, input)
  const rich = { root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null,
    format: '', indent: 0, children: [{ type: 'text', version: 1, text: 'Synthetic', format: 0, detail: 0, mode: 'normal', style: '' }] }] } }
  const pathname = `/authority-${stamp}/`
  let doc = await call(editor, { action: 'create', siteId: site.siteId, content: { title: 'Authority', summary: 'Synthetic', body: rich, pathname,
    seo: { title: 'Authority', description: 'Synthetic fixture', indexIntent: 'noindex' }, geographicDescription: 'Synthetic' } })
  for (const [whom, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) {
    doc = await call(whom, { action, id: doc.id, expectedVersion: doc.version })
  }
  assert.equal(doc.state, 'published')
  const claim = (await payload.db.pool.query(`SELECT state FROM route_claims WHERE site_id = $1 AND pathname = $2`, [site.id, pathname])).rows[0]
  assert.equal(claim?.state, 'published', 'published route claim')
  if (phase !== 'down') {
    // Everything written while the schema was down is still there and attestation is enforced again.
    const earlier = (await payload.db.pool.query(`SELECT count(*)::integer AS n FROM route_claims WHERE pathname LIKE '/authority-down%' AND state = 'published'`)).rows[0].n
    if (phase === 'up') assert.ok(earlier >= 1, 'publications made while down survive the up migration')
    await assert.rejects(payload.db.pool.query(`INSERT INTO sites (site_id, name, primary_locale, market, status, updated_at, created_at)
      VALUES ($1, 'Forged', 'en', 'global', 'active', now(), now())`, [`forged-${stamp}`]), /Application attestation required/)
    await assert.rejects(payload.db.pool.query(`INSERT INTO users (email, role, hash, salt, login_attempts, updated_at, created_at)
      VALUES ($1, 'administrator', 'x', 'x', 0, now(), now())`, [`forged-${stamp}@example.test`]), /Application identity attestation required/)
  }
  console.log(`TER-34 authority ${phase}: memberships, declarative workflow and routed publication as illapa_app passed`)
} finally {
  await payload.destroy()
}
