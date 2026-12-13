import assert from 'node:assert/strict'
import Ajv from 'ajv'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import spec from '../../../packages/contracts/public-v2.openapi.json'
import { PublicV1Client } from '../../../packages/contracts/public-v1.client'
import { isPublicSettingsV2 } from '../../../packages/contracts/public-settings-v2'
import { assertDisposable, command, email, markets, password, rich, type Actor } from './ter40-fixture'
import { publishImage } from './publish-image'

assertDisposable()
const base = process.env.CMS_TEST_REST_URL!
assert.equal(new URL(base).hostname, '127.0.0.1')
assert.equal(new URL(base).protocol, 'http:')
assert.match(new URL(base).port, /^[1-9]\d{0,4}$/)
const payload = await getPayload({ config })
const client = new PublicV1Client(base)
const ajv = new Ajv({ strict: false, validateFormats: false })
const schema = ajv.compile({ ...spec, $ref: '#/components/schemas/PublicSettingsV2' })
const siteId = 'illapa-pt'
const read = async (market: string) => {
  const response = await fetch(base + '/public/v2/settings?' + new URLSearchParams({ siteId: market }))
  assert.equal(response.status, 200, await response.clone().text())
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const body: unknown = await response.json()
  assert.ok(isPublicSettingsV2(body))
  assert.ok(schema(body), ajv.errorsText(schema.errors))
  return body
}
const login = async (role: string) => {
  const response = await fetch(base + '/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: email(role), password: password() }) })
  assert.equal(response.status, 200)
  return (await response.json()).token as string
}
const rest = (token: string, body: object) => fetch(base + '/api/site-settings/editorial', {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: 'JWT ' + token }, body: JSON.stringify(body),
})
try {
  const actor = async (role: string): Promise<Actor> => {
    const { docs: [user] } = await payload.find({ collection: 'users', where: { email: { equals: email(role) } }, limit: 1 })
    assert.ok(user)
    return { ...user, collection: 'users' }
  }
  const [admin, editor, reviewer, publisher, outsider] = await Promise.all(['admin', 'editor', 'reviewer', 'publisher', 'outsider'].map(actor))
  const { docs: [pt] } = await payload.find({ collection: 'sites', where: { siteId: { equals: siteId } }, limit: 1 })
  const { docs: [en] } = await payload.find({ collection: 'sites', where: { siteId: { equals: 'illapa-en' } }, limit: 1 })
  const { docs: [settings] } = await payload.find({ collection: 'site-settings', user: editor, overrideAccess: false, draft: true,
    where: { site: { equals: pt.id } }, limit: 1 })
  const { docs: [enPage] } = await payload.find({ collection: 'pages', where: { site: { equals: en.id } }, limit: 1 })
  const { docs: [ptPage] } = await payload.find({ collection: 'pages', where: { site: { equals: pt.id } }, limit: 1 })
  assert.ok(enPage && ptPage && settings)
  const state = async () => {
    const { rows: [result] } = await payload.db.pool.query(
      "SELECT version_id FROM editorial_resources WHERE collection='site-settings' AND document_id=$1", [String(settings.id)])
    return { id: String(settings.id), expectedVersion: result.version_id as string }
  }

  const before = await Promise.all(markets.map(([market]) => read(market)))
  for (const [index, [market, locale]] of markets.entries()) {
    const v1 = await client.getSettings({ siteId: market })
    assert.equal(v1.title, `Marca histórica ${locale}`)
    assert.deepEqual(v1.mainNavigation, [{ label: 'Principal', pathname: '/recursos/', children: [{ label: 'Submenú histórico', pathname: '/recursos/' }] }])
    assert.equal(before[index].title, v1.title)
    assert.equal(before[index].favicon, null)
    assert.equal(Object.hasOwn(before[index], 'domains'), false)
  }

  // The outsider has a preset editor grant on PT: the special capability is the only missing authority.
  const membership = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: pt.id, user: outsider.id, role: 'editor' } })
  const denied = { ...await state(), action: 'edit', content: { title: 'Acceso denegado' } }
  await assert.rejects(() => command(payload, outsider, 'site-settings', denied), { status: 403 })
  assert.equal((await rest(await login('outsider'), denied)).status, 403)
  const role = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: 'Edición de ajustes PT', scope: 'site', capabilities: ['pages.read', 'settings.manage', 'media.read', 'media.manage'] } })
  const { docs: [grant] } = await payload.find({ collection: 'site-memberships',
    where: { and: [{ user: { equals: editor.id } }, { site: { equals: pt.id } }] }, limit: 1 })
  await payload.update({ collection: 'site-memberships', id: grant.id, user: admin, overrideAccess: false, data: { authorizationRole: role.id } })
  await payload.delete({ collection: 'site-memberships', id: membership.id, user: admin, overrideAccess: false })
  const token = await login('editor')
  const update = { ...await state(), action: 'edit' }
  const link = (relationTo: 'pages' | 'categories', value: number) => ({ label: 'Destino', linkKind: relationTo === 'pages' ? 'page' : 'category',
    target: { relationTo, value } })
  for (const url of ['javascript:alert(1)', 'http://example.com/', 'https://user:secret@example.com/', 'https://127.0.0.1/',
    'https://10.0.0.1/', 'https://localhost/', 'https://[::1]/']) {
    const content = { mainNavigation: [{ label: 'Enlace peligroso', linkKind: 'external', externalUrl: url }] }
    await assert.rejects(() => command(payload, editor, 'site-settings', { ...update, content }), { status: 400 })
    assert.equal((await rest(token, { ...update, content })).status, 400, url)
  }
  for (const content of [
    { contactEmail: 'ventas@empresa' }, { contactPhone: 'teléfono inválido' },
    { mainNavigation: [{ label: 'Nuevo tour sin tipo', target: { relationTo: 'tours', value: 1 } }] },
  ]) {
    await assert.rejects(() => command(payload, editor, 'site-settings', { ...update, content }), { status: 400 })
    assert.equal((await rest(token, { ...update, content })).status, 400)
  }

  const wrongSite = { ...update, content: { mainNavigation: [link('pages', enPage.id)] } }
  await assert.rejects(() => command(payload, editor, 'site-settings', wrongSite), { status: 400 })
  assert.equal((await rest(token, wrongSite)).status, 400)
  const draftPage = await command(payload, admin, 'pages', { action: 'create', siteId,
    content: { title: 'Destino no publicado', slug: 'destino-en-borrador', summary: 'Borrador', body: rich('Borrador') } })
  assert.equal((await rest(token, { ...update, content: { mainNavigation: [link('pages', Number(draftPage.id))] } })).status, 409)

  const root = await command(payload, admin, 'categories', { action: 'create', siteId, content: { title: 'Cultura', slug: 'cultura' } })
  await command(payload, admin, 'categories', { action: 'publish-direct', id: root.id, expectedVersion: root.version })
  const category = await command(payload, admin, 'categories', { action: 'create', siteId,
    content: { title: 'Festivales', slug: 'festivales', parent: Number(root.id) } })
  await command(payload, admin, 'categories', { action: 'publish-direct', id: category.id, expectedVersion: category.version })
  const logo = await publishImage({ payload, base, token, actors: { editor, reviewer, publisher }, siteId,
    title: 'Logo PT', color: { r: 30, g: 110, b: 50 } })
  const icon = await publishImage({ payload, base, token, actors: { editor, reviewer, publisher }, siteId,
    title: 'Icono PT', color: { r: 110, g: 30, b: 50 } })
  await publishImage({ payload, base, token, actors: { editor, reviewer, publisher }, siteId,
    title: 'Logo PT alternativo', color: { r: 40, g: 80, b: 160 } })
  const external = { label: 'Enlace exterior', linkKind: 'external', externalUrl: 'https://example.com/pt/' }
  const content = { title: 'Marca verificada PT', tagline: 'Lema verificado', logo: logo.id, favicon: icon.id, brandTone: 'neutral',
    headerMode: 'brand-and-tagline', contactWhatsapp: '+5511999991234', contactAddress: 'Rua Fixture 12',
    socialLinks: [{ network: 'instagram', externalUrl: 'https://www.instagram.com/example/' }],
    mainNavigation: [{ label: 'Agrupador PT', linkKind: 'group', subItems: [link('categories', Number(category.id)),
      { ...link('pages', ptPage.id), label: 'Enlace oculto', hidden: true }, external] }],
    footerColumns: [{ heading: 'Columna PT', links: [external] }],
    seoTitle: 'SEO verificado PT', seoDescription: 'Descripción verificada PT', indexIntent: 'noindex',
  }
  const edit = await rest(token, { ...update, content })
  assert.equal(edit.status, 200, await edit.clone().text())
  assert.deepEqual(await read(siteId), before[2], 'el borrador permanece privado')
  const revision = await state()
  assert.equal((await rest(token, { ...revision, action: 'submit' })).status, 200)
  await command(payload, reviewer, 'site-settings', { ...revision, action: 'approve' })
  assert.deepEqual(await read(siteId), before[2], 'la aprobación no publica')
  await command(payload, publisher, 'site-settings', { ...revision, action: 'publish' })

  const published = await read(siteId)
  assert.deepEqual(published.mainNavigation, [{ kind: 'group', label: 'Agrupador PT', children: [
    { kind: 'category', label: 'Destino', pathname: '/cultura/festivales/' }, { kind: 'external', label: 'Enlace exterior', url: 'https://example.com/pt/' },
  ] }])
  assert.equal(published.footerColumns[0]?.heading, 'Columna PT')
  assert.equal(published.contact?.whatsapp, '+5511999991234')
  assert.equal(published.seo?.title, 'SEO verificado PT')
  assert.equal(published.logo?.alt, 'Logo PT alt')
  assert.equal(published.favicon?.alt, 'Icono PT alt')
  assert.ok(published.favicon)
  const faviconURL = base + published.favicon.urls.card
  assert.match(published.favicon.urls.card, /^\/public\/v2\/settings\/image\?/)
  assert.match(published.logo?.urls.card ?? '', /^\/public\/v1\/image\?/)
  const image = await fetch(faviconURL)
  const head = await fetch(faviconURL, { method: 'HEAD' })
  assert.equal(image.status, 200)
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('content-length'), String((await image.arrayBuffer()).byteLength))
  assert.equal(head.headers.get('cache-control'), 'private, no-store, max-age=0')
  assert.equal((await head.arrayBuffer()).byteLength, 0)
  assert.equal((await fetch(faviconURL.replace('/v2/settings/', '/v1/'))).status, 400)
  assert.equal((await fetch(faviconURL.replace(/generation=[a-f0-9]{32}/, 'generation=' + '0'.repeat(32)))).status, 404)
  assert.equal((await fetch(faviconURL.replace(siteId, 'illapa-en'))).status, 404)
  assert.deepEqual((await client.getSettings({ siteId })).mainNavigation, [], 'v1 permanece cerrado y excluye destinos nuevos')
  assert.deepEqual(await Promise.all(['illapa-en', 'illapa-es'].map(read)), before.slice(0, 2))
  // Rotate the brand image use in the panel fixture while proving withdrawn
  // favicon bytes disappear immediately. Clear the withdrawal in settings.
  await icon.withdraw()
  assert.equal((await read(siteId)).favicon, null)
  assert.equal((await fetch(faviconURL)).status, 404)
  const fixed = await command(payload, editor, 'site-settings', { ...await state(), action: 'edit', content: { favicon: logo.id } })
  const fix = { id: fixed.id, expectedVersion: fixed.version }
  await command(payload, editor, 'site-settings', { ...fix, action: 'submit' })
  await command(payload, reviewer, 'site-settings', { ...fix, action: 'approve' })
  await command(payload, publisher, 'site-settings', { ...fix, action: 'publish' })
  console.log('TER-40: revisiones históricas, REST/Local API, contrato v2, medios y aislamiento PT/EN/ES verificados')
} finally { await payload.destroy() }
