import assert from 'node:assert/strict'
import { APIError, createLocalReq, getPayload, type CollectionSlug, type PayloadRequest } from 'payload'
import config from './editorial.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { activeSiteCookie, getActiveSite, setActiveSite } from '../src/editorial/activeSite'

// ADR-007 §2.2. Runs only against the disposable fixture DB after setup-editorial.ts.
assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_editorial_test')
const payload = await getPayload({ config })
const password = 'disposable-active-site-test-password'
try {
  // CI runs this after combined.integration.ts on the same fixture DB: reuse its administrator.
  const existingAdmin = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existingAdmin ?? await provisionAdministrator(payload, 'active-site-admin@example.test', password)), collection: 'users' as const }
  const makeUser = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `active-site-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const editor = await makeUser('editor'); const outsider = await makeUser('outsider')
  const site = async (siteId: string, status: 'active' | 'draft' = 'active') => payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId, name: siteId, primaryLocale: siteId.endsWith('pt') ? 'pt' : 'es', market: 'global', status } })
  const es = await site('active-es'); const pt = await site('active-pt'); const en = await site('active-en')
  for (const target of [es, pt]) await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: editor.id, site: target.id, role: 'editor' } })
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: outsider.id, site: en.id, role: 'editor' } })

  const call = async (user: typeof editor, slug: string, input: object) => {
    const fields = payload.collections[slug as CollectionSlug]?.config.custom?.illapaEditorial?.contentFields
    assert.ok(Array.isArray(fields))
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input)
  }
  const esCategory = await call(editor, 'categories', { action: 'create', siteId: es.siteId, content: { title: 'Destinos ES' } })
  const ptCategory = await call(editor, 'categories', { action: 'create', siteId: pt.siteId, content: { title: 'Destinos PT' } })
  await call(outsider, 'categories', { action: 'create', siteId: en.siteId, content: { title: 'Destinations EN' } })

  const reqWith = async (user: typeof editor, cookie?: string, init: { method?: string; body?: unknown; origin?: string; host?: string } = {}) => {
    const headers = new Headers({ host: init.host ?? '127.0.0.1:3001' })
    if (cookie !== undefined) headers.set('cookie', cookie)
    if (init.origin) headers.set('origin', init.origin)
    const req = await createLocalReq({ user, req: { headers } as Partial<PayloadRequest> }, payload)
    if (init.body !== undefined) req.json = async () => init.body
    return req
  }
  const titles = async (user: typeof editor, cookie?: string) => (await payload.find({ collection: 'categories', req: await reqWith(user, cookie), user,
    overrideAccess: false, draft: true, depth: 0, limit: 100 })).docs.map(doc => doc.title).sort()

  // Without preference: membership scope (server callers and pre-selector sessions).
  assert.deepEqual(await titles(editor), ['Destinos ES', 'Destinos PT'])
  // The preference narrows to the active site only.
  assert.deepEqual(await titles(editor, `${activeSiteCookie}=active-es`), ['Destinos ES'])
  assert.deepEqual(await titles(editor, `${activeSiteCookie}=active-pt`), ['Destinos PT'])
  // A forged preference for a site without membership never widens scope.
  assert.deepEqual(await titles(editor, `${activeSiteCookie}=active-en`), [])
  assert.deepEqual(await titles(editor, `${activeSiteCookie}=active-es; ${activeSiteCookie}=active-en`), ['Destinos ES', 'Destinos PT'], 'ambiguous cookies are ignored, not merged')
  // Direct reads by ID honour the same scope.
  const byId = async (id: string, cookie: string) => payload.findByID({ collection: 'categories', id, req: await reqWith(editor, cookie), user: editor, overrideAccess: false, draft: true, depth: 0, disableErrors: true })
  assert.ok(await byId(esCategory.id, `${activeSiteCookie}=active-es`))
  assert.equal(await byId(ptCategory.id, `${activeSiteCookie}=active-es`), null)

  // Selection endpoint: only accessible sites, same origin, strict body.
  const selectable = await (await getActiveSite(await reqWith(editor))).json() as { active: string | null; sites: { siteId: string }[] }
  assert.deepEqual(selectable.sites.map(entry => entry.siteId), ['active-es', 'active-pt'])
  assert.equal(selectable.active, null)
  const local = 'http://127.0.0.1:3001'
  const actor = String(editor.id)
  const unchanged = await setActiveSite(await reqWith(editor, `${activeSiteCookie}=active-es`, {
    body: { siteId: 'active-pt', onlyIfUnset: true, expectedActor: actor }, origin: local,
  }))
  assert.equal((await unchanged.json()).active, 'active-es', 'automatic selection preserves an existing explicit choice')
  assert.equal(unchanged.headers.get('set-cookie'), null, 'no second effective cookie write')
  await assert.rejects(setActiveSite(await reqWith(editor, undefined, {
    body: { siteId: 'active-es', expectedActor: String(outsider.id) }, origin: local,
  })), (error: unknown) => error instanceof APIError && error.status === 409, 'stale identity cannot select for a new session')
  const automatic = await setActiveSite(await reqWith(editor, undefined, {
    body: { siteId: 'active-es', onlyIfUnset: true, expectedActor: actor }, origin: local,
  }))
  assert.equal((await automatic.json()).actor, actor)
  assert.match(automatic.headers.get('set-cookie') ?? '', /illapa-active-site=active-es/)
  const selected = await setActiveSite(await reqWith(editor, undefined, { body: { siteId: 'active-pt' }, origin: local }))
  assert.equal(selected.status, 200)
  assert.equal(selected.headers.get('cache-control'), 'no-store')
  assert.equal(selected.headers.get('set-cookie'), 'illapa-active-site=active-pt; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000')
  const secureSelection = await setActiveSite(await reqWith(editor, undefined, { body: { siteId: 'active-pt' }, origin: 'https://cms.example.org', host: 'cms.example.org' }))
  assert.match(secureSelection.headers.get('set-cookie') ?? '', /; Secure$/)
  // `null` means "no Origin header" (undefined would fall back to the default).
  const rejected = async (body: unknown, user = editor, origin: string | null = local, host?: string) => {
    await assert.rejects(async () => setActiveSite(await reqWith(user, undefined, { body, origin: origin ?? undefined, host })), (error: unknown) => error instanceof APIError && [400, 403].includes(error.status))
  }
  await rejected({ siteId: 'active-en' })
  await rejected({ siteId: 'missing-site' })
  await rejected({ siteId: 'active-es', extra: true })
  await rejected({ siteId: 'active-es', onlyIfUnset: 'yes' })
  await rejected({ siteId: 'ACTIVE-ES' })
  await rejected({ siteId: 'active-es' }, outsider)
  // Origin is mandatory, must name this host, and plain http is loopback-only.
  await rejected({ siteId: 'active-es' }, editor, null)
  await rejected({ siteId: 'active-es' }, editor, 'null')
  await rejected({ siteId: 'active-es' }, editor, 'https://attacker.test')
  await rejected({ siteId: 'active-es' }, editor, 'http://127.0.0.1:4000')
  await rejected({ siteId: 'active-es' }, editor, 'http://cms.example.org', 'cms.example.org')
  // Archived sites leave the selector, and a cookie issued before archival stops scoping reads to them.
  await payload.update({ collection: 'sites', id: pt.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  await rejected({ siteId: 'active-pt' })
  assert.deepEqual(await titles(editor, `${activeSiteCookie}=active-pt`), [])
  assert.equal(await byId(ptCategory.id, `${activeSiteCookie}=active-pt`), null)
  const afterArchive = await (await getActiveSite(await reqWith(editor, `${activeSiteCookie}=active-pt`))).json() as { active: string | null }
  assert.equal(afterArchive.active, null)
  console.log('ADR-007: active site narrows Local API scope, rejects forged/foreign/archived selections and never widens access')
} finally {
  await payload.destroy()
}
