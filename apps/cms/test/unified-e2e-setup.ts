import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

/** ADR-007 E2E / acceptance seed: three active market sites and synthetic
 * accounts with separated roles. Disposable or acceptance databases only.
 * Password comes from the environment and is never printed. */
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
assert.ok(password.length >= 20, 'ILLAPA_E2E_PASSWORD (20+ characters) is required')
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const payload = await getPayload({ config })
try {
  assert.equal((await payload.count({ collection: 'users', overrideAccess: true })).totalDocs, 0, 'requires an empty users collection')
  const admin = { ...await provisionAdministrator(payload, `${prefix}-admin@example.test`, password), collection: 'users' as const }
  const user = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${prefix}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const editor = await user('editor'); const reviewer = await user('reviewer'); const publisher = await user('publisher'); await user('outsider')
  // Editor of a single site, used to prove a forged preference never widens scope.
  const ptOnly = await user('ptonly')
  for (const [siteId, name, primaryLocale] of [['illapa-en', 'Illapa English', 'en'], ['illapa-es', 'Illapa Español', 'es'], ['illapa-pt', 'Illapa Português', 'pt']] as const) {
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name, primaryLocale, market: 'global', status: 'active' } })
    for (const [member, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: member.id, site: site.id, role } })
    }
    if (siteId === 'illapa-pt') await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: ptOnly.id, site: site.id, role: 'editor' } })
  }
  console.log(`ADR-007 seed: 3 sites and 6 synthetic accounts (${prefix}-admin/editor/reviewer/publisher/outsider/ptonly)`)
} finally {
  await payload.destroy()
}
