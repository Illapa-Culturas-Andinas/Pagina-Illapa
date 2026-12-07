import assert from 'node:assert/strict'
import Ajv from 'ajv'
import openapi from '../../../packages/contracts/public-v1.openapi.json'
import { PublicV1Client, PublicV1HttpError } from '../../../packages/contracts/public-v1.client.ts'
import { verifyRouteEvidence } from './route-evidence.integration'
import { fixtureOwnerPool } from './owner-fixture'
import { verifyMedia } from './media.integration'
import { verifyPolicies } from './policy.integration'
import { verifyPublicContract } from './public-contract.integration'
import { structuredBody } from './structured-fixture.mjs'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { editorialFields, contentTypes, taxonomyTypes, type ContentType, type EditorialType } from '../src/collections/content/fields'
import { resolvePublishedRoute } from '../src/routing/resolve'
import { readPublicContent } from '../src/public/v1'
import { isPublicContentV1 } from '../src/public/contract'
import { verifyDraftDiagnostics, verifyWithdrawnDraftDiagnostics } from './draft-diagnostics.integration'

if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_ter10_test') throw new Error('Dedicated disposable TER-10 database required')
const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'Real REST server required')
const payload = await getPayload({ config })
const fixtureOwner = fixtureOwnerPool(payload)
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const validatePublicWire = ajv.compile({ ...openapi, $ref: '#/components/schemas/PublicContentV1' })
const password = 'ter10-disposable-editorial-password'
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
export const fixture = (type: ContentType, pathname: string, extra = {}) => ({ title: 'Development fixture ' + type, summary: 'Not an approved commercial offer', body: rich('Original development fixture'), pathname,
  seo: { title: 'Development fixture', description: 'Development fixture, not an approved commercial offer', indexIntent: 'noindex' },
  ...(type === 'tours' ? { productIdentity: pathname, durationDays: 5, itinerary: [{ stage: 1, title: 'Preparation fixture', description: rich('Confirm with Operations') }], faq: [{ question: 'Is this approved?', answer: 'No, development only' }] } : {}),
  ...(type === 'destinations' ? { geographicDescription: 'Cusco development fixture' } : {}),
  ...(type === 'experiences' ? { activityIdentity: 'trekking-fixture' } : {}),
  ...(type === 'articles' ? { primaryTopic: 'Preparation', searchIntent: 'Informational', authorName: 'Development author', editorialKind: 'guide', sources: [{ label: 'Source fixture', url: 'https://example.test/source', consultedAt: '2026-11-19T00:00:00.000Z' }] } : {}),
  ...(type === 'pages' ? { pageKind: pathname === '/' ? 'home' : 'commercial-hub', sections: [{ blockType: 'prose', heading: 'Original hub', body: rich('Original introduction') }] } : {}), ...extra })
type Doc = { id: string; version: string; state: string }
const action = (action: string, doc: Doc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
const call = async (user: TypedUser | undefined, type: EditorialType, input: unknown) => editorialCommand(await createLocalReq({ user }, payload), type, editorialFields(type).map(field => 'name' in field ? field.name : ''), input)
const http = (path: string, token?: string, body?: object) => fetch(rest + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'JWT ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })

try {
  assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0, 'Start with a fresh disposable database')
  const initial = await provisionAdministrator(payload, 'ter10-admin@example.test', password)
  const admin = { ...initial, collection: 'users' as const }
  const users: TypedUser[] = [], tokens: string[] = []
  for (const name of ['editor', 'reviewer', 'publisher', 'outsider']) {
    const user = await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `ter10-${name}@example.test`, password, role: 'member' } })
    users.push({ ...user, collection: 'users' })
    const login = await http('/api/users/login', undefined, { email: user.email, password })
    assert.equal(login.status, 200); tokens.push((await login.json()).token)
  }
  const [editor, reviewer, publisher, outsider] = users
  const sites = []
  for (const siteId of ['ter10-en', 'ter10-other']) sites.push(await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status: 'active' } }))
  const grants = []
  for (const [at, role] of ['editor', 'reviewer', 'publisher'].entries()) grants.push(await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: users[at].id, site: sites[0].id, role: role as 'editor' | 'reviewer' | 'publisher' } }))
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: outsider.id, site: sites[1].id, role: 'editor' } })
  const create = (type: ContentType, path: string, extra = {}) => call(editor, type, { action: 'create', siteId: 'ter10-en', content: fixture(type, path, extra) })
  const publish = async (type: EditorialType, doc: Doc) => { await call(editor, type, action('submit', doc)); await call(reviewer, type, action('approve', doc)); return call(publisher, type, action('publish', doc)) }
  for (const user of [undefined, outsider, reviewer]) await assert.rejects(() => call(user, 'pages', { action: 'create', siteId: 'ter10-en', content: fixture('pages', '/denied/') }))
  assert.equal((await http('/api/editorial/workspace')).status, 403)
  assert.equal((await http('/api/editorial/workspace?siteId=ter10-en', tokens[3])).status, 403)
  assert.equal((await http('/api/editorial/workspace?siteId=missing-site', tokens[3])).status, 403)
  const originDenied = await fetch(rest + '/api/pages/editorial', { method: 'POST', headers: { authorization: 'JWT ' + tokens[0], origin: 'https://untrusted.example', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create', siteId: 'ter10-en', content: fixture('pages', '/origin-denied/') }) })
  assert.equal(originDenied.status, 403)
  const dualRole = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: editor.id, site: sites[0].id, role: 'reviewer' } })
  const { asset, pending, withdraw } = await verifyMedia(payload, users, tokens, rest, fixtureOwner)
  await payload.delete({ collection: 'site-memberships', user: admin, overrideAccess: false, id: dualRole.id })
  const mediaReferences = [{ asset, usage: 'gallery' }]
  await assert.rejects(() => create('pages', '/wrong-media-kind/', { mediaReferences: [{ asset, usage: 'document' }] }))
  await assert.rejects(() => call(outsider, 'pages', { action: 'create', siteId: 'ter10-other',
    content: fixture('pages', '/foreign-media/', { mediaReferences }) }))
  for (const type of contentTypes) {
    const draft = await create(type, '/pending-media-' + type + '/', { mediaReferences: [{ asset: pending, usage: 'gallery' }] })
    await assert.rejects(() => call(editor, type, action('submit', draft)), /Medio no disponible/)
  }
  const termsWithMedia: { type: EditorialType; doc: Doc }[] = []
  const imagePage = await create('pages', '/governed-image-fixture/', { sections: [
    { blockType: 'governed-image', heading: 'Approved image', image: asset },
  ] })
  await publish('pages', imagePage)
  const imageResponse = await http('/public/v1/content?siteId=ter10-en&pathname=%2Fgoverned-image-fixture%2F')
  assert.equal(imageResponse.status, 200)
  assert.match(imageResponse.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(imageResponse.headers.get('x-robots-tag'), 'noindex, nofollow')
  const imageDTO = await imageResponse.json()
  const imagePath: string = imageDTO.details.sections[0].image.urls.card
  assert.match(imagePath, /^\/public\/v1\/image\?siteId=ter10-en&pathname=%2Fgoverned-image-fixture%2F&section=0&variant=card&generation=[a-f0-9]{32}$/)
  assert.deepEqual(imageDTO.details.sections[0], { type: 'governed-image', heading: 'Approved image',
    image: { title: 'Media integration', alt: 'Corrected description', urls: {
      original: imagePath.replace('variant=card', 'variant=original'), card: imagePath,
      hero: imagePath.replace('variant=card', 'variant=hero'),
    } } })
  const imageBytes = await http(imagePath)
  assert.equal(imageBytes.status, 200)
  assert.equal(imageBytes.headers.get('content-type'), 'image/webp')
  assert.match(imageBytes.headers.get('cache-control') ?? '', /no-store/)
  assert.match(imageBytes.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.ok((await imageBytes.arrayBuffer()).byteLength > 0)
  const imageHead = await fetch(rest + imagePath, { method: 'HEAD' })
  assert.equal(imageHead.status, 200)
  assert.ok(Number(imageHead.headers.get('content-length')) > 0)
  assert.equal((await imageHead.arrayBuffer()).byteLength, 0)
  for (const variant of ['original', 'hero']) {
    const response = await http(imagePath.replace('variant=card', 'variant=' + variant))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/webp')
    assert.ok((await response.arrayBuffer()).byteLength > 0)
  }
  const imageQuery = Object.fromEntries(new URL(imagePath, rest).searchParams)
  const imageRequest = { siteId: imageQuery.siteId, pathname: imageQuery.pathname, section: Number(imageQuery.section),
    variant: 'card' as const, generation: imageQuery.generation }
  assert.ok((await new PublicV1Client(rest).getImage(imageRequest)).byteLength > 0)
  await new PublicV1Client(rest).headImage(imageRequest)
  for (const invalid of ['&variant=document', '&section=99', '&extra=1']) {
    const path = invalid.startsWith('&variant=') ? imagePath.replace('variant=card', 'variant=document') : imagePath + invalid
    assert.ok([400, 404].includes((await http(path)).status))
  }
  assert.equal((await http(imagePath.replace('siteId=ter10-en', 'siteId=ter10-other'))).status, 404)
  assert.ok(!JSON.stringify(imageDTO).includes('/assets'))
  for (const type of taxonomyTypes) {
    const term = (title: string, parent?: string) => call(editor, type, { action: 'create', siteId: 'ter10-en',
      content: { title, ...(parent ? { parent: Number(parent) } : {}) } })
    const foreign = await call(outsider, type, { action: 'create', siteId: 'ter10-other', content: { title: 'Foreign private term' } })
    if (type === 'categories') {
      // Derivation treats a foreign category like an absent one.
      for (const parent of [foreign.id, '2147483647']) {
        await assert.rejects(() => term('Invalid', parent), {
          status: 400, message: 'La categoría principal no existe en este sitio.',
        })
      }
    } else {
      await assert.rejects(() => term('Invalid', foreign.id), /Referencia no disponible/)
    }
    const root = await term('Root')
    assert.equal((await http('/api/' + type + '/editorial', tokens[0], { action: 'create', siteId: 'ter10-en',
      content: { title: 'Duplicate', slug: ' RÓOT ' } })).status, 409)
    await call(outsider, type, { action: 'create', siteId: 'ter10-other', content: { title: 'Root' } })
    await assert.rejects(() => call(editor, type, { action: 'create', siteId: 'ter10-en', content: { title: 'Invalid slug', slug: '../root' } }), /slug/i)
    await assert.rejects(() => call(editor, type, { action: 'create', siteId: 'ter10-en', content: { title: 'Pending image', image: pending } }), /Medio no disponible/)
    await assert.rejects(() => call(outsider, type, { action: 'create', siteId: 'ter10-other', content: { title: 'Foreign image', image: asset } }), /Medio no disponible/)
    const pictured = await call(editor, type, { action: 'create', siteId: 'ter10-en', content: { title: 'Pictured term', image: asset } })
    await publish(type, pictured)
    const picturedDraft = await call(editor, type, action('edit', pictured, { description: 'Image remains associated' }))
    await call(editor, type, action('submit', picturedDraft))
    await call(reviewer, type, action('approve', picturedDraft))
    termsWithMedia.push({ type, doc: picturedDraft })
    const child = await term('Child', root.id)
    const leaf = await term('Leaf', child.id)
    if (type === 'categories') {
      const fourthLevel = await term('Depth 4', leaf.id)
      await assert.rejects(() => term('Beyond depth limit', fourthLevel.id), { status: 400, message: /máximo 4 niveles/ })
    }
    await assert.rejects(() => call(editor, type, action('edit', root, { parent: Number(root.id) })), /propio padre/)
    await assert.rejects(() => call(editor, type, action('edit', root, { parent: Number(leaf.id) })), /ciclo/)
    await assert.rejects(() => publish(type, child), /Publique primero/)
    await publish(type, root)
    await call(publisher, type, action('publish', child))
    await publish(type, leaf)
    await assert.rejects(() => call(editor, type, action('edit', child, { parent: null })), /término en uso/)
    const changed = await call(editor, type, action('edit', child, { sortOrder: 42 }))
    assert.notEqual(changed.version, child.version)
    await assert.rejects(() => call(editor, type, action('submit', child)), /Stale version/)
    await assert.rejects(() => call(publisher, type, action('publish', changed)), /approval/)
    await assert.rejects(() => call(editor, type, action('edit', root, { parent: Number(leaf.id) })), /ciclo/)
    const live = await payload.findByID({ collection: type, id: child.id, user: editor, overrideAccess: false, depth: 0 })
    assert.equal(live.parent, Number(root.id))
    assert.equal(live.sortOrder, 0)
    const renamed = await call(editor, type, action('edit', changed, { slug: ' NÚEVO hijo ' }))
    const audit = await http(`/api/editorial/workspace?siteId=ter10-en&collection=${type}&id=${child.id}`, tokens[0])
    assert.equal(audit.status, 200)
    const entries = (await audit.json()).history
    assert.ok(entries.some((entry: { previous_slug: string; next_slug: string; version_id: string }) =>
      entry.previous_slug === 'child' && entry.next_slug === 'nuevo-hijo' && entry.version_id === renamed.version))
    assert.equal((await http('/api/' + type + '/editorial', tokens[0], { action: 'create', siteId: 'ter10-en',
      content: { title: 'Child' } })).status, 409, 'Published slug remains reserved during editing')
    await publish(type, renamed)
    const updated = await payload.findByID({ collection: type, id: child.id, depth: 0 })
    assert.equal(updated.sortOrder, 42)
    assert.equal(updated.slug, 'nuevo-hijo')
    assert.equal(updated.indexIntent, 'noindex')
    await term('Child')
    await assert.rejects(() => payload.update({ collection: type, id: root.id, user: editor, overrideAccess: true, data: { title: 'Denied' } }), /workflow/)
    for (const overrideAccess of [false, true]) {
      await assert.rejects(() => payload.delete({ collection: type, id: root.id, user: editor, overrideAccess }), /workflow/)
    }
    const deleted: Response = await fetch(rest + '/api/' + type + '/' + root.id, { method: 'DELETE', headers: { authorization: 'JWT ' + tokens[0] } })
    assert.equal(deleted.status, 403)
    assert.equal((await http('/api/' + type, tokens[0], { title: 'Denied', site: sites[0].id })).status, 403)
    assert.equal((await http('/api/' + type + '/' + root.id)).status, 403)
    const panel = await http('/api/editorial/workspace?collection=' + type + '&siteId=ter10-en', tokens[0])
    assert.equal(panel.status, 200)
    const data = await panel.json()
    assert.ok(data.choices[type].some((row: { id: number }) => row.id === Number(root.id)))
    assert.ok(!JSON.stringify(data).includes('Foreign private term'))
    assert.deepEqual(data.fields.map((f: { name: string }) => f.name), ['title', 'slug', 'description', 'sortOrder', 'indexIntent', 'parent', 'image',
      ...(type === 'categories' ? ['defaultProfile', 'landingPage', 'seoTitle', 'seoDescription'] : [])])
    assert.equal((await payload.db.pool.query('SELECT 1 FROM route_claims WHERE collection=$1', [type])).rowCount, 0)
    await assert.rejects(() => create('articles', '/invalid-assignment/', { [type]: [Number(foreign.id)] }), /Referencia no disponible/)
    await publish('articles', await create('articles', '/with-' + type + '/', { title: 'Article assigned to ' + type, [type]: [Number(child.id)] }))
  }
  const docs: Partial<Record<ContentType, Doc>> = {}
  for (const type of contentTypes) {
    assert.equal(payload.collections[type].config.custom?.illapaEditorial?.routable, true)
    await assert.rejects(() => create(type, '/invalid-' + type, { body: { root: { type: 'root', children: [{ type: 'upload', value: 1 }] } } }))
    docs[type] = await create(type, '/' + type + '/fixture/', { mediaReferences,
      title: type === 'destinations' ? 'Cusco development fixture' : type === 'experiences' ? 'Trekking development fixture' : 'Development fixture ' + type })
    await publish(type, docs[type]!)
    for (const overrideAccess of [true, false]) await assert.rejects(() => payload.update({ collection: type, id: docs[type]!.id, user: editor, overrideAccess, data: { title: 'Native bypass' } }))
    await assert.rejects(() => payload.restoreVersion({ collection: type, id: docs[type]!.version, user: editor, overrideAccess: true }))
    await assert.rejects(() => payload.delete({ collection: type, id: docs[type]!.id, user: editor, overrideAccess: true }))
    assert.equal((await http(`/api/${type}/${docs[type]!.id}`)).status, 403)
  }
  for (const type of contentTypes) {
    const url = `/public/v1/content?siteId=ter10-en&pathname=%2F${type}%2Ffixture%2F`
    const response = await http(url)
    assert.equal(response.status, 200, type)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow')
    const dto = await response.json()
    assert.equal(isPublicContentV1(dto), true, `wire contract: ${type}`)
    assert.equal(validatePublicWire(dto), true, `OpenAPI response ${type}: ${ajv.errorsText(validatePublicWire.errors)}`)
    assert.equal(dto.schemaVersion, 1); assert.equal(dto.collection, type)
    assert.equal(dto.siteId, 'ter10-en'); assert.equal(dto.pathname, `/${type}/fixture/`)
    assert.equal(dto.title, type === 'destinations' ? 'Cusco development fixture' : type === 'experiences' ? 'Trekking development fixture' : 'Development fixture ' + type)
    assert.ok(!JSON.stringify(dto).includes('mediaReferences'))
    assert.ok(!JSON.stringify(dto).includes('approvedVersion'))
    assert.ok(!JSON.stringify(dto).includes('/assets'))
  }
  // The generated consumer against the real server and database, not a mock.
  const consumer = new PublicV1Client(rest)
  for (const type of contentTypes) {
    const dto = await consumer.getContent({ siteId: 'ter10-en', pathname: `/${type}/fixture/` })
    assert.equal('collection' in dto && dto.collection, type)
    const listed = await consumer.getListing({ siteId: 'ter10-en', model: type, limit: 25 })
    assert.ok(listed.items.some(item => 'pathname' in item && item.pathname === `/${type}/fixture/`), `client listing: ${type}`)
  }
  await assert.rejects(consumer.getContent({ siteId: 'ter10-en', pathname: '/absent-from-site/' }),
    error => error instanceof PublicV1HttpError && error.status === 404)
  await assert.rejects(create('articles', '/credential-source/', { sources: [
    { label: 'Private', url: 'https://user:secret@example.test/private', consultedAt: '2026-11-19T00:00:00.000Z' },
  ] }), /sin credenciales/)
  // Two active sites share locale and path. The allowlist authorizes both, but
  // route ownership and every projected relation remain bound to siteId.
  const otherReviewer = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: reviewer.id, site: sites[1].id, role: 'reviewer' } })
  const otherPublisher = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: publisher.id, site: sites[1].id, role: 'publisher' } })
  const createOther = (type: ContentType, path: string, extra = {}) => call(outsider, type,
    { action: 'create', siteId: 'ter10-other', content: fixture(type, path, extra) })
  await assert.rejects(() => createOther('pages', '/foreign-image/', { sections: [
    { blockType: 'governed-image', heading: 'Wrong site', image: asset },
  ] }), /Medio no disponible/)
  const publishOther = async (type: ContentType, doc: Doc) => {
    await call(outsider, type, action('submit', doc))
    await call(reviewer, type, action('approve', doc))
    await call(publisher, type, action('publish', doc))
  }
  const otherDestination = await createOther('destinations', '/destinations/fixture/', { title: 'Other site destination' })
  await publishOther('destinations', otherDestination)
  const otherPage = await createOther('pages', '/pages/fixture/',
    { title: 'Other site page', destinations: [Number(otherDestination.id)] })
  await publishOther('pages', otherPage)
  const sameRoute = '/public/v1/content?pathname=%2Fpages%2Ffixture%2F&siteId='
  const firstSiteResponse = await http(sameRoute + 'ter10-en')
  const secondSiteResponse = await http(sameRoute + 'ter10-other')
  assert.equal(firstSiteResponse.status, 200); assert.equal(secondSiteResponse.status, 200)
  const firstSite = await firstSiteResponse.json(), secondSite = await secondSiteResponse.json()
  assert.equal(isPublicContentV1(firstSite), true); assert.equal(isPublicContentV1(secondSite), true)
  assert.equal(firstSite.title, 'Development fixture pages')
  assert.equal(secondSite.title, 'Other site page')
  assert.deepEqual(secondSite.related.destinations, [{ collection: 'destinations', pathname: '/destinations/fixture/', title: 'Other site destination' }])
  assert.ok(!JSON.stringify(secondSite).includes('Cusco development fixture'))
  assert.equal((await http(sameRoute + 'ter10-unlisted')).status, 404)
  const manyDestinations = [Number(otherDestination.id)]
  for (let at = 0; at < 6; at++) {
    const destination = await createOther('destinations', `/destinations/extra-${at}/`, { title: `Other destination ${at}` })
    await publishOther('destinations', destination)
    manyDestinations.push(Number(destination.id))
  }
  const expandedPage = await call(outsider, 'pages', action('edit', otherPage, { destinations: manyDestinations }))
  await publishOther('pages', expandedPage)
  const originalFindVersions = payload.findVersions
  let versionReads = 0
  payload.findVersions = new Proxy(originalFindVersions, { apply(target, thisArg, args) {
    versionReads++
    return Reflect.apply(target, thisArg, args)
  } })
  try {
    const expanded = await readPublicContent(payload, 'ter10-other', '/pages/fixture/')
    assert.equal(expanded.related.destinations?.length, 7)
    assert.ok(versionReads <= 3, `Expected grouped Payload version reads; got ${versionReads}`)
  } finally { payload.findVersions = originalFindVersions }
  await payload.delete({ collection: 'site-memberships', id: otherReviewer.id, user: admin, overrideAccess: false })
  await payload.delete({ collection: 'site-memberships', id: otherPublisher.id, user: admin, overrideAccess: false })
  for (const url of [
    '/public/v1/content?siteId=ter10-en&pathname=%2Fmissing%2F',
    '/public/v1/content?siteId=ter10-other&pathname=%2Ftours%2Ffixture%2F',
  ]) assert.equal((await http(url)).status, 404)
  for (const url of [
    '/public/v1/content?siteId=ter10-en&pathname=https%3A%2F%2Fevil.test',
    '/public/v1/content?siteId=ter10-en&siteId=ter10-other&pathname=%2F',
    '/public/v1/content?siteId=ter10-en&pathname=%2F%2561dmin%2F',
  ]) assert.equal((await http(url)).status, 400)
  const forgedHost = await fetch(rest + '/public/v1/content?siteId=ter10-other&pathname=%2F', { headers: { host: 'trusted.example', 'x-forwarded-host': 'trusted.example' } })
  assert.equal(forgedHost.status, 404)
  await create('pages', '/draft-public-fixture/', { title: 'Public draft isolation fixture' })
  assert.equal((await http('/public/v1/content?siteId=ter10-en&pathname=%2Fdraft-public-fixture%2F')).status, 404)
  await create('pages', '/draft-image-fixture/', { sections: [{ blockType: 'governed-image', heading: 'Draft', image: asset }] })
  assert.equal((await http(imagePath.replace('governed-image-fixture', 'draft-image-fixture'))).status, 404)
  assert.equal((await http('/public/v1/content?siteId=ter10-en&pathname=%2Fdraft-image-fixture%2F')).status, 404)
  await payload.update({ collection: 'sites', id: sites[0].id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  const archived = await http('/public/v1/content?siteId=ter10-en&pathname=%2Ftours%2Ffixture%2F')
  assert.equal(archived.status, 404)
  assert.deepEqual(await archived.json(), { error: { code: 'NOT_FOUND', message: 'Content unavailable' } })
  await payload.update({ collection: 'sites', id: sites[0].id, user: admin, overrideAccess: false, data: { status: 'active' } })
  const publicTour = await create('tours', '/public-version-fixture/', { title: 'Public version isolation fixture', destinations: [Number(docs.destinations!.id)] })
  await publish('tours', publicTour)
  const exactBefore = await readPublicContent(payload, 'ter10-en', '/public-version-fixture/')
  assert.deepEqual(exactBefore.related.destinations, [{ collection: 'destinations', pathname: '/destinations/fixture/', title: 'Cusco development fixture' }])
  const draftEdit = await call(editor, 'tours', action('edit', publicTour, { title: 'Unpublished title fixture' }))
  assert.equal((await readPublicContent(payload, 'ter10-en', '/public-version-fixture/')).title, exactBefore.title)
  await publish('tours', draftEdit)
  assert.equal((await readPublicContent(payload, 'ter10-en', '/public-version-fixture/')).title, 'Unpublished title fixture')
  const concurrentEdit = await call(editor, 'tours', action('edit', draftEdit, { title: 'Concurrent public fixture' }))
  const [generations] = await Promise.all([
    Promise.all(Array.from({ length: 4 }, () => readPublicContent(payload, 'ter10-en', '/public-version-fixture/'))),
    publish('tours', concurrentEdit),
  ])
  for (const dto of generations) assert.ok(['Unpublished title fixture', 'Concurrent public fixture'].includes(dto.title))
  assert.equal((await readPublicContent(payload, 'ter10-en', '/public-version-fixture/')).title, 'Concurrent public fixture')
  console.log('TER-13 public v1: five anonymous DTOs, private API denial, site/path/Host negatives, draft and exact-version reads passed')
  for (const type of contentTypes) {
    const doc = docs[type]!
    const before = await payload.findByID({ collection: type, id: doc.id, user: editor, overrideAccess: false, draft: false, depth: 0 })
    const edited = await call(editor, type, action('edit', doc, { summary: 'Edited development fixture ' + type }))
    assert.equal((await payload.findByID({ collection: type, id: doc.id, user: editor, overrideAccess: false, draft: false, depth: 0 })).summary, before.summary)
    await publish(type, edited)
    assert.equal((await payload.findByID({ collection: type, id: doc.id, user: editor, overrideAccess: false, draft: false, depth: 0 })).summary, 'Edited development fixture ' + type)
    Object.assign(doc, edited)
  }
  console.log('TER-10 models: all five entities created, edited, validated and published via native snapshots; anonymous/native bypass denied')
  for (const path of ['/api/test', '/a/../b', '/%61dmin', '/bad?query', 'https://example.test']) await assert.rejects(() => create('pages', path))
  await assert.rejects(() => create('articles', '/TOURS/fixture'))
  await call(outsider, 'pages', { action: 'create', siteId: 'ter10-other', content: fixture('pages', '/tours/fixture/') })
  const home = await create('pages', '/', { title: 'Home development fixture' })
  await publish('pages', home)
  await assert.rejects(() => create('tours', '/'))
  // The inverse home rule applies to draft commands, through Local API and REST.
  for (const path of ['/home/', '/index/', '/another-home/']) {
    await assert.rejects(() => create('pages', path, { pageKind: 'home' }), /portada/)
    const invalid = await http('/api/pages/editorial', tokens[0], { action: 'create', siteId: 'ter10-en', content: fixture('pages', path, { pageKind: 'home' }) })
    assert.equal(invalid.status, 400)
  }
  await assert.rejects(() => call(editor, 'pages', action('edit', home, { pathname: '/home/' })), /portada/)
  await assert.rejects(() => call(editor, 'pages', action('edit', home, { pageKind: 'institutional' })), /portada/)
  const otherHome = await call(outsider, 'pages', { action: 'create', siteId: 'ter10-other', content: fixture('pages', '/', { title: 'Other site private home' }) })
  assert.ok(otherHome.id)
  await verifyRouteEvidence(payload, fixtureOwner)
  const emptySelection = [{ blockType: 'selection', heading: 'Required selection fixture', items: [] }]
  const validSelection = [{ blockType: 'selection', heading: 'Required selection fixture', items: [{ relationTo: 'tours', value: Number(docs.tours!.id) }] }]
  for (const mode of ['Local API', 'REST']) {
    const perform = async (actor: number, input: object): Promise<Doc> => {
      if (mode === 'Local API') return call(users[actor], 'pages', input)
      const response = await http('/api/pages/editorial', tokens[actor], input)
      assert.equal(response.status, 200, await response.clone().text())
      return response.json()
    }
    let selection = await perform(0, { action: 'create', siteId: 'ter10-en', content: fixture('pages', '/b2-selection-' + (mode === 'REST' ? 'rest' : 'local') + '/', { title: 'B2 ' + mode + ' selection fixture', sections: emptySelection }) })
    for (let round = 0; round < 2; round++) {
      const draft = await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: true, depth: 0 })
      assert.equal(draft.sections?.[0].blockType, 'selection')
      const publishedBefore = round ? await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: false, depth: 0 }) : null
      const versions = await payload.db.pool.query('SELECT count(*) FROM _pages_v WHERE parent_id=$1', [selection.id])
      const events = await payload.db.pool.query("SELECT count(*) FROM editorial_events WHERE collection='pages' AND document_id=$1", [selection.id])
      await assert.rejects(() => call(editor, 'pages', action('submit', selection)), /sections.items.*obligatorio/)
      const deniedSubmit = await http('/api/pages/editorial', tokens[0], action('submit', selection))
      assert.equal(deniedSubmit.status, 400)
      assert.match(await deniedSubmit.text(), /sections.items.*obligatorio/)
      const state = (await payload.db.pool.query("SELECT state,version_id FROM editorial_resources WHERE collection='pages' AND document_id=$1", [selection.id])).rows[0]
      assert.equal(state.state, 'draft'); assert.equal(state.version_id, selection.version)
      assert.deepEqual((await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: true, depth: 0 })).sections, draft.sections)
      assert.equal((await payload.db.pool.query('SELECT count(*) FROM _pages_v WHERE parent_id=$1', [selection.id])).rows[0].count, versions.rows[0].count)
      assert.equal((await payload.db.pool.query("SELECT count(*) FROM editorial_events WHERE collection='pages' AND document_id=$1", [selection.id])).rows[0].count, events.rows[0].count)
      await assert.rejects(() => call(reviewer, 'pages', action('approve', selection)), /in review/)
      await assert.rejects(() => call(publisher, 'pages', action('publish', selection)), /approval/)
      if (publishedBefore) assert.deepEqual((await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: false, depth: 0 })).sections, publishedBefore.sections)
      if (mode === 'Local API' && round === 0) {
        // Simulate a legacy in-review snapshot accepted by the previous validator.
        // The native revision and hash are unchanged; current approval must refuse it.
        await payload.db.pool.query("UPDATE editorial_resources SET state='in-review' WHERE collection='pages' AND document_id=$1", [selection.id])
        await fixtureOwner.query("INSERT INTO editorial_events(collection,document_id,version_id,actor_id,action) VALUES('pages',$1,$2,$3,'submit')", [selection.id, selection.version, editor.id])
        await assert.rejects(() => call(reviewer, 'pages', action('approve', selection)), /sections.items.*obligatorio/)
        assert.equal((await http('/api/pages/editorial', tokens[1], action('approve', selection))).status, 400)
        assert.equal((await payload.db.pool.query("SELECT count(*) FROM editorial_events WHERE collection='pages' AND document_id=$1 AND action='approve'", [selection.id])).rows[0].count, '0')
      }
      selection = await perform(0, action('edit', selection, { sections: validSelection }))
      const approvedSnapshot = await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: true, depth: 0 })
      await perform(0, action('submit', selection)); await perform(1, action('approve', selection)); await perform(2, action('publish', selection))
      assert.deepEqual((await payload.findByID({ collection: 'pages', id: selection.id, user: editor, overrideAccess: false, draft: false, depth: 0 })).sections, approvedSnapshot.sections)
      if (!round) selection = await perform(0, action('edit', selection, { sections: emptySelection }))
    }
    const prose = { blockType: 'prose', heading: 'Introduction', body: rich('Introduction text') }
    const ordered = await perform(0, action('edit', selection, { sections: [prose, ...validSelection] }))
    await perform(0, action('submit', ordered))
    await perform(1, action('approve', ordered))
    const reordered = await perform(0, action('edit', ordered, { sections: [...validSelection, prose] }))
    assert.notEqual(reordered.version, ordered.version)
    const historical = await payload.findVersionByID({ collection: 'pages', id: ordered.version, depth: 0 })
    assert.deepEqual(historical.version.sections?.map(row => row.blockType), ['prose', 'selection'])
    const revisions = await payload.db.pool.query(
      "SELECT content_hash FROM editorial_revisions WHERE collection='pages' AND document_id=$1 AND version_id IN ($2,$3)",
      [ordered.id, ordered.version, reordered.version])
    assert.equal(new Set(revisions.rows.map(row => row.content_hash)).size, 2)
    const unknown = action('edit', reordered, { sections: [{ blockType: 'unregistered' }] })
    if (mode === 'REST') {
      assert.equal((await http('/api/pages/editorial', tokens[0], unknown)).status, 400)
      assert.equal((await http('/api/pages/editorial', tokens[2], action('publish', ordered))).status, 409)
      assert.equal((await http('/api/pages/editorial', tokens[2], action('publish', reordered))).status, 409)
      const native: Response = await fetch(rest + '/api/pages/' + reordered.id, { method: 'PATCH',
        headers: { authorization: 'JWT ' + tokens[0], 'content-type': 'application/json' }, body: JSON.stringify({ sections: [] }) })
      assert.equal(native.status, 403)
    } else {
      await assert.rejects(() => call(editor, 'pages', unknown), /bloque desconocido/)
      await assert.rejects(() => call(publisher, 'pages', action('publish', ordered)), /Stale version/)
      await assert.rejects(() => call(publisher, 'pages', action('publish', reordered)), /approval/)
      await assert.rejects(() => payload.update({ collection: 'pages', id: reordered.id, user: editor,
        overrideAccess: true, data: { sections: [] } }), /authorized editorial workflow/)
    }
    await perform(0, action('submit', reordered))
    await perform(1, action('approve', reordered))
    await perform(2, action('publish', reordered))
    const published = await payload.findByID({ collection: 'pages', id: reordered.id, user: publisher, overrideAccess: false, depth: 0 })
    assert.deepEqual(published.sections?.map(row => row.blockType), ['selection', 'prose'])
  }
  const crossSelection = [{ ...validSelection[0], items: [{ relationTo: 'pages', value: Number(otherHome.id) }] }]
  await assert.rejects(() => create('pages', '/b2-cross-selection/', { sections: crossSelection }), /Referencia/)
  assert.equal((await http('/api/pages/editorial', tokens[0], { action: 'create', siteId: 'ter10-en', content: fixture('pages', '/b2-cross-rest/', { sections: crossSelection }) })).status, 400)
  console.log('B2 Local API + REST: incomplete selections retained as drafts, submit/legacy approval denied, published snapshot preserved, completed selections independently approved and published; cross-site selection denied')
  const structured = await create('articles', '/structured-audit/', { body: structuredBody(Number(home.id)) })
  const opened = await payload.findByID({ collection: 'articles', id: structured.id, user: editor, overrideAccess: false, draft: true, depth: 0 })
  assert.deepEqual(opened.body, structuredBody(Number(home.id)))
  const updatedBody = structuredClone(opened.body)
  ;(updatedBody.root.children[7] as { children: { text: string }[] }).children[0].text = 'Edited paragraph only'
  const editedStructure = await call(editor, 'articles', action('edit', structured, { body: updatedBody }))
  await publish('articles', editedStructure)
  const publishedStructure = await payload.findByID({ collection: 'articles', id: structured.id, user: editor, overrideAccess: false, draft: false, depth: 0 })
  assert.deepEqual(publishedStructure.body, updatedBody)
  assert.deepEqual(publishedStructure.body.root.children.slice(0, 7), opened.body.root.children.slice(0, 7))
  assert.equal((await payload.db.pool.query("SELECT count(*) FROM content_links WHERE collection='articles' AND document_id=$1 AND target_collection='pages' AND target_id=$2 AND slot='published'", [structured.id, home.id])).rows[0].count, '1')
  await assert.rejects(() => call(publisher, 'articles', { ...action('publish', editedStructure), content: { body: rich('Substitution') } }), /Unknown command field/)
  const shapeChange = structuredClone(updatedBody)
  ;(shapeChange.root.children[0] as { tag: string }).tag = 'h3'
  const changedStructure = await call(editor, 'articles', action('edit', editedStructure, { body: shapeChange }))
  await assert.rejects(() => call(publisher, 'articles', action('publish', changedStructure)), /approval/)
  assert.deepEqual((await payload.findByID({ collection: 'articles', id: structured.id, user: editor, overrideAccess: false, draft: false, depth: 0 })).body, updatedBody)
  await publish('articles', changedStructure)
  console.log('TER-10 structured content: exact Lexical round trip, independent approval, inline identity index, shape edits require review; bidirectional home rules REST/Local API passed')
  const collision = await Promise.allSettled([create('pages', '/race/', { title: 'Route collision page fixture' }), create('articles', '/race/')])
  assert.equal(collision.filter(result => result.status === 'fulfilled').length, 1)
  const released = await create('pages', '/release-reservation/', { title: 'Released reservation fixture' })
  await call(editor, 'pages', action('edit', released, { pathname: null }))
  await create('articles', '/release-reservation/')
  // Database uniqueness also holds independently of the application lock.
  const resourceA = docs.pages!, resourceB = docs.articles!
  const clientA = await payload.db.pool.connect(), clientB = await payload.db.pool.connect()
  try {
    await clientA.query('BEGIN'); await clientB.query('BEGIN')
    await clientA.query("INSERT INTO route_claims(site_id,pathname,collection,document_id,state) VALUES($1,'/sql-race/','pages',$2,'reserved')", [sites[0].id, resourceA.id])
    const contender = clientB.query("INSERT INTO route_claims(site_id,pathname,collection,document_id,state) VALUES($1,'/sql-race/','articles',$2,'reserved')", [sites[0].id, resourceB.id])
    const failed = assert.rejects(contender, (error: { code?: string }) => error.code === '23505')
    await clientA.query('COMMIT'); await failed; await clientB.query('ROLLBACK')
  } finally { clientA.release(); clientB.release() }
  console.log('TER-10 routes: cross-collection collision, site isolation, root, malformed routes, concurrent reservations and raw PostgreSQL uniqueness passed')
  const foreign = await call(outsider, 'destinations', { action: 'create', siteId: 'ter10-other', content: fixture('destinations', '/other-cusco/') })
  await assert.rejects(() => create('tours', '/cross-site/', { destinations: [Number(foreign.id)] }))
  await assert.rejects(() => create('articles', '/cross-site-inline/', { body: { root: { ...rich('root').root, children: [{ ...rich('p').root.children[0], children: [{ type: 'link', version: 3, direction: null, format: '', indent: 0, fields: { linkType: 'internal', newTab: false, doc: { relationTo: 'destinations', value: Number(foreign.id) } }, children: rich('text').root.children[0].children }] }] } } }), /Referencia/)
  const foreignTour = await call(outsider, 'tours', { action: 'create', siteId: 'ter10-other', content: fixture('tours', '/foreign-tour/') })
  const victim = await payload.findByID({ collection: 'tours', id: foreignTour.id, user: outsider, overrideAccess: false, draft: true, depth: 0 })
  const forgedRow = { ...victim.itinerary![0], title: 'Own document only' }
  const own = await create('tours', '/row-identity-fixture/', { title: 'Row identity fixture', itinerary: [forgedRow] })
  const ownDoc = await payload.findByID({ collection: 'tours', id: own.id, user: editor, overrideAccess: false, draft: true, depth: 0 })
  assert.notEqual(ownDoc.itinerary![0].id, victim.itinerary![0].id)
  assert.deepEqual((await payload.findByID({ collection: 'tours', id: foreignTour.id, user: outsider, overrideAccess: false, draft: true, depth: 0 })).itinerary, victim.itinerary)
  const parent = docs.destinations!
  const child = await create('destinations', '/destinations/child/', { title: 'Child destination fixture', parent: Number(parent.id) })
  await assert.rejects(() => call(editor, 'destinations', action('edit', parent, { parent: Number(parent.id) })))
  await assert.rejects(() => call(editor, 'destinations', action('edit', parent, { parent: Number(child.id) })))
  await publish('destinations', child)
  const nonPrefixed = await create('destinations', '/cusco-independent/', { title: 'Independent path fixture', parent: Number(parent.id) })
  await publish('destinations', nonPrefixed)
  const publicChild = await readPublicContent(payload, 'ter10-en', '/cusco-independent/')
  assert.equal(publicChild.collection, 'destinations')
  assert.deepEqual(publicChild.breadcrumbs.map(crumb => crumb.pathname), ['/', '/destinations/fixture/', '/cusco-independent/'])
  assert.deepEqual(publicChild.details.parent, { collection: 'destinations', pathname: '/destinations/fixture/', title: 'Cusco development fixture' })
  const childRoute = await resolvePublishedRoute(await createLocalReq({ user: editor }, payload), 'ter10-en', '/destinations/child/')
  assert.deepEqual(childRoute?.breadcrumbs.map(crumb => crumb.pathname), ['/', '/destinations/fixture/', '/destinations/child/'])
  const related = await create('tours', '/peru-tours/salkantay-fixture/', { title: 'Salkantay development fixture', destinations: [Number(parent.id)], experiences: [Number(docs.experiences!.id)] })
  await publish('tours', related)
  const hub = await create('pages', '/hubs/salkantay-fixture/', { title: 'Salkantay commercial hub fixture', tours: [Number(related.id)] })
  await publish('pages', hub)
  const diagnosedPage = await verifyDraftDiagnostics({ payload, fixtureOwner, rest, tokens, users, admin, site: sites[0], asset, related, create, call })
  for (const change of [{ itinerary: [{ stage: 2, title: 'Changed', description: rich('Changed itinerary') }] }, { faq: [{ question: 'Changed?', answer: 'Changed FAQ' }] }, { destinations: [] }]) {
    const before = await payload.findByID({ collection: 'tours', id: related.id, user: editor, overrideAccess: false, draft: false, depth: 0 })
    const edited = await call(editor, 'tours', action('edit', related, change))
    const duringDraft = await payload.findByID({ collection: 'tours', id: related.id, user: editor, overrideAccess: false, draft: false, depth: 0 })
    assert.deepEqual(duringDraft.itinerary, before.itinerary); assert.deepEqual(duringDraft.faq, before.faq); assert.deepEqual(duringDraft.destinations, before.destinations)
    assert.notEqual(edited.version, related.version)
    await assert.rejects(() => call(publisher, 'tours', action('publish', related)))
    Object.assign(related, edited)
    await publish('tours', related)
  }
  const original = await payload.findByID({ collection: 'tours', id: related.id, user: editor, overrideAccess: false, draft: false })
  const changed = await call(editor, 'tours', action('edit', related, { pathname: '/salkantay-custom/' }))
  assert.equal((await payload.findByID({ collection: 'tours', id: related.id, user: editor, overrideAccess: false, draft: false })).pathname, original.pathname)
  await assert.rejects(() => call(editor, 'tours', action('submit', changed)))
  const revised = await call(editor, 'tours', action('edit', changed, { routeChange: { reason: 'Fixture architecture change', decision: 'redirect-proposal', note: 'Identity links stay valid; redirect awaits TER-13/29' } }))
  await call(editor, 'tours', action('submit', revised))
  await assert.rejects(() => call(editor, 'tours', action('approve', revised)))
  await call(reviewer, 'tours', action('approve', revised))
  const results = await Promise.allSettled([call(publisher, 'tours', action('publish', revised)), call(publisher, 'tours', action('publish', revised))])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((await payload.findByID({ collection: 'tours', id: related.id, user: editor, overrideAccess: false, draft: false })).pathname, '/salkantay-custom/')
  assert.equal((await payload.db.pool.query("SELECT count(*) FROM content_links WHERE collection='pages' AND document_id=$1 AND target_collection='tours' AND target_id=$2 AND slot='published'", [hub.id, related.id])).rows[0].count, '1')
  await assert.rejects(() => create('pages', String(original.pathname)), 'previous URL retained against reuse')
  // A historical URL can be reclaimed only by its original owner, after review.
  const restoredRoute = await call(editor, 'tours', action('edit', revised, { pathname: original.pathname, routeChange: { reason: 'Deliberate historical restoration', decision: 'replace', note: 'Identity preserved' } }))
  await publish('tours', restoredRoute)
  assert.equal((await resolvePublishedRoute(await createLocalReq({ user: editor }, payload), 'ter10-en', String(original.pathname)))?.contentId, related.id)
  const movedAgain = await call(editor, 'tours', action('edit', restoredRoute, { pathname: '/salkantay-custom/', routeChange: { reason: 'Restore fixture path', decision: 'replace', note: 'Reviewed again' } }))
  await publish('tours', movedAgain)
  Object.assign(revised, movedAgain)
  const history = await payload.db.pool.query('SELECT * FROM route_events WHERE collection=$1 AND document_id=$2 ORDER BY id DESC', ['tours', related.id])
  assert.equal(history.rows[0].old_pathname, original.pathname); assert.equal(history.rows[0].reviewer_id, reviewer.id)
  await assert.rejects(() => payload.db.pool.query('UPDATE route_events SET actor_id=0'))
  const resolved = await resolvePublishedRoute(await createLocalReq({ user: editor }, payload), 'ter10-en', '/SALKANTAY-custom')
  assert.equal(resolved?.contentId, related.id); assert.equal(resolved?.approvedVersion, revised.version)
  assert.equal(resolved?.breadcrumbs[0].pathname, '/')
  assert.equal(await resolvePublishedRoute(await createLocalReq({ user: outsider }, payload), 'ter10-en', '/salkantay-custom/'), null)
  assert.equal(await resolvePublishedRoute(await createLocalReq({ user: editor }, payload), 'ter10-en', String(original.pathname)), null)
  // Fail after route update but before Payload publication: transaction must roll both back.
  const rollback = await call(editor, 'pages', action('edit', docs.pages!, { pathname: '/rollback-target/', routeChange: { reason: 'Rollback test', decision: 'replace', note: 'Disposable only' } }))
  await call(editor, 'pages', action('submit', rollback)); await call(reviewer, 'pages', action('approve', rollback))
  const update = payload.update
  payload.update = new Proxy(update, { apply(target, thisArg, args) { if (args[0].collection === 'pages' && Reflect.get(args[0].data, '_status') === 'published') throw new Error('Injected publication failure'); return Reflect.apply(target, thisArg, args) } })
  try { await assert.rejects(() => call(publisher, 'pages', action('publish', rollback))) } finally { payload.update = update }
  assert.equal((await payload.db.pool.query("SELECT pathname FROM route_claims WHERE collection='pages' AND document_id=$1 AND state='published'", [rollback.id])).rows[0].pathname, '/pages/fixture/')
  console.log('TER-10 publication: compound edits invalidate approval; public snapshot preserved; reviewed route/history atomic; concurrent publish and injected rollback passed')
  const tampered = await create('tours', '/tamper-itinerary-fixture/', { title: 'Tampered itinerary fixture' })
  await call(editor, 'tours', action('submit', tampered)); await call(reviewer, 'tours', action('approve', tampered))
  const itinerary = await payload.db.pool.query('SELECT title FROM _tours_v_version_itinerary WHERE _parent_id=$1', [tampered.version])
  assert.equal(itinerary.rows.length, 1)
  await payload.db.pool.query('UPDATE _tours_v_version_itinerary SET title=$1 WHERE _parent_id=$2', ['Tampered without a new version', tampered.version])
  await assert.rejects(() => call(publisher, 'tours', action('publish', tampered)), /Native revision changed/)
  await payload.db.pool.query('UPDATE _tours_v_version_itinerary SET title=$1 WHERE _parent_id=$2', [itinerary.rows[0].title, tampered.version])
  await call(publisher, 'tours', action('publish', tampered))
  const linkTamper = await create('articles', '/tamper-inline-fixture/', { body: structuredBody(Number(home.id)) })
  await call(editor, 'articles', action('submit', linkTamper)); await call(reviewer, 'articles', action('approve', linkTamper))
  const stored = await payload.db.pool.query('SELECT version_body FROM _articles_v WHERE id=$1', [linkTamper.version])
  const forgedBody = structuredClone(stored.rows[0].version_body)
  forgedBody.root.children[6].children[0].fields.doc.value = Number(docs.pages!.id)
  await payload.db.pool.query('UPDATE _articles_v SET version_body=$1 WHERE id=$2', [JSON.stringify(forgedBody), linkTamper.version])
  await assert.rejects(() => call(publisher, 'articles', action('publish', linkTamper)), /Native revision changed/)
  await payload.db.pool.query('UPDATE _articles_v SET version_body=$1 WHERE id=$2', [JSON.stringify(stored.rows[0].version_body), linkTamper.version])
  await payload.delete({ collection: 'site-memberships', id: grants[1].id, user: admin, overrideAccess: false })
  await assert.rejects(() => call(publisher, 'articles', action('publish', linkTamper)), /authority was revoked/)
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: reviewer.id, site: sites[0].id, role: 'reviewer' } })
  await call(publisher, 'articles', action('publish', linkTamper))
  console.log('TER-10 inline security: SQL reference tampering and revoked approving reviewer block publication')
  const reorderedImagePage = await call(editor, 'pages', action('edit', imagePage, { sections: [
    { blockType: 'prose', heading: 'Earlier section', body: rich('Approved order change') },
    { blockType: 'governed-image', heading: 'Approved image', image: asset },
  ] }))
  await publish('pages', reorderedImagePage)
  const reorderedResponse = await http('/public/v1/content?siteId=ter10-en&pathname=%2Fgoverned-image-fixture%2F')
  assert.equal(reorderedResponse.status, 200)
  const activeImagePath: string = (await reorderedResponse.json()).details.sections[1].image.urls.card
  assert.match(activeImagePath, /section=1&variant=card&generation=[a-f0-9]{32}$/)
  assert.notEqual(activeImagePath, imagePath)
  assert.equal((await http(imagePath)).status, 404, 'old generation must not serve a different section')
  assert.equal((await fetch(rest + imagePath, { method: 'HEAD' })).status, 404)
  assert.equal((await http(activeImagePath)).status, 200)
  // A remains published when B loses required governed media. Every link surface must
  // follow B's current public availability, including a parent breadcrumb.
  const mediaTarget = { relationTo: 'pages', value: Number(imagePage.id) }
  const linkedArticle = await create('articles', '/media-link-source/', {
    body: structuredBody(Number(imagePage.id)), pages: [Number(imagePage.id)],
    contextualLinks: [{ label: 'Image page', target: mediaTarget }],
    highlights: [{ target: mediaTarget, caption: 'Featured image page' }],
  })
  await publish('articles', linkedArticle)
  const selectedPage = await create('pages', '/media-selection-source/', { sections: [
    { blockType: 'selection', heading: 'Image page selection', items: [mediaTarget] },
  ] })
  await publish('pages', selectedPage)
  const linkedBefore = await readPublicContent(payload, 'ter10-en', '/media-link-source/')
  assert.deepEqual(linkedBefore.related.pages?.map(link => link.pathname), ['/governed-image-fixture/'])
  assert.deepEqual(linkedBefore.contextualLinks.map(link => link.target.pathname), ['/governed-image-fixture/'])
  assert.deepEqual(linkedBefore.highlights.map(link => link.target.pathname), ['/governed-image-fixture/'])
  assert.ok(JSON.stringify(linkedBefore.body).includes('/governed-image-fixture/'))
  const selectedBefore = await http('/public/v1/content?siteId=ter10-en&pathname=%2Fmedia-selection-source%2F')
  assert.equal(selectedBefore.status, 200)
  assert.deepEqual((await selectedBefore.json()).details.sections[0].items.map(
    (link: { pathname: string }) => link.pathname), ['/governed-image-fixture/'])
  const pageListing = '/public/v1/listing?siteId=ter10-en&model=pages&limit=25'
  const listedBefore = await http(pageListing)
  assert.equal(listedBefore.status, 200)
  assert.ok((await listedBefore.json()).items.some((item: { pathname: string }) => item.pathname === '/governed-image-fixture/'))
  const otherSiteBefore = await readPublicContent(payload, 'ter10-other', '/pages/fixture/')
  const otherSiteDestinations = otherSiteBefore.related.destinations?.map(link => link.pathname)
  assert.ok(otherSiteDestinations?.includes('/destinations/fixture/'))
  const [racedImage] = await Promise.all([http(activeImagePath), withdraw()])
  assert.ok([200, 404].includes(racedImage.status), 'a concurrent read may finish if authorized before withdrawal')
  assert.equal((await http(activeImagePath)).status, 404)
  assert.equal((await fetch(rest + activeImagePath, { method: 'HEAD' })).status, 404)
  await verifyWithdrawnDraftDiagnostics(rest, tokens[0], diagnosedPage)
  for (const { type, doc } of termsWithMedia) {
    await assert.rejects(() => call(publisher, type, action('publish', doc)), /Medio no disponible/)
    await assert.rejects(() => call(editor, type, action('edit', doc, { sortOrder: 3 })), /Medio no disponible/)
  }
  assert.equal((await http('/public/v1/content?siteId=ter10-en&pathname=%2Fgoverned-image-fixture%2F')).status, 404)
  assert.equal((await http('/public/v1/content?siteId=ter10-en&pathname=%2Fpages%2Ffixture%2F')).status, 404)
  const listedAfter = await http(pageListing)
  assert.equal(listedAfter.status, 200)
  assert.ok(!(await listedAfter.json()).items.some((item: { pathname: string }) => item.pathname === '/governed-image-fixture/'))
  const linkedAfterResponse = await http('/public/v1/content?siteId=ter10-en&pathname=%2Fmedia-link-source%2F')
  assert.equal(linkedAfterResponse.status, 200)
  const linkedAfter = await linkedAfterResponse.json()
  assert.deepEqual(linkedAfter.related.pages, [])
  assert.deepEqual(linkedAfter.contextualLinks, [])
  assert.deepEqual(linkedAfter.highlights, [])
  assert.ok(!JSON.stringify(linkedAfter.body).includes('/governed-image-fixture/'))
  assert.ok(JSON.stringify(linkedAfter.body).includes('Internal identity link'), 'Lexical text remains after link suppression')
  const selectedAfterResponse = await http('/public/v1/content?siteId=ter10-en&pathname=%2Fmedia-selection-source%2F')
  assert.equal(selectedAfterResponse.status, 200)
  assert.deepEqual((await selectedAfterResponse.json()).details.sections[0].items, [])
  const childAfter = await readPublicContent(payload, 'ter10-en', '/cusco-independent/')
  if (childAfter.collection !== 'destinations') throw new Error('Expected destination fixture')
  assert.deepEqual(childAfter.breadcrumbs.map(crumb => crumb.pathname), ['/', '/cusco-independent/'])
  assert.equal(childAfter.details.parent, null)
  assert.deepEqual((await readPublicContent(payload, 'ter10-other', '/pages/fixture/')).related.destinations?.map(
    link => link.pathname), otherSiteDestinations, 'withdrawal in the first site cannot alter the other site')
  for (const type of contentTypes) {
    await assert.rejects(() => create(type, '/withdrawn-' + type + '/', { mediaReferences }), /Medio no disponible/)
    const historical = await payload.findByID({ collection: type, id: docs[type]!.id, user: editor,
      overrideAccess: false, draft: false, depth: 0 })
    assert.equal(historical.mediaReferences?.[0]?.asset, asset)
  }
  for (const token of tokens.slice(0, 3)) {
    const workspace = await http('/api/editorial/workspace?siteId=ter10-en&collection=tours&id=' + related.id, token)
    assert.equal(workspace.status, 200)
    const state = await workspace.json(); assert.equal(state.sites.length, 1); assert.ok(state.fields.some((field: { name: string }) => field.name === 'pathname'))
    assert.ok(Array.isArray(state.sites[0].roles), 'PostgreSQL enum arrays must serialize as a JSON array')
    assert.ok(state.resources.some((resource: { published_pathname: string }) => resource.published_pathname === '/salkantay-custom/'))
    assert.equal((await fetch(rest + '/admin/editorial', { headers: { cookie: 'payload-token=' + token } })).status, 200)
  }
  const offPage = await http('/api/editorial/workspace?siteId=ter10-en&collection=pages&page=999&id=' + docs.pages!.id, tokens[0])
  assert.equal(offPage.status, 200)
  assert.ok((await offPage.json()).documents.some((doc: { id: number }) => String(doc.id) === docs.pages!.id), 'selected document remains available outside the result page')
  assert.equal((await http('/api/editorial/workspace?siteId=ter10-en&collection=pages&page=999&id=' + otherHome.id, tokens[0])).status, 404)
  const conflict = await http('/api/editorial/workspace?siteId=ter10-en&pathname=/salkantay-custom/', tokens[0])
  assert.equal((await conflict.json()).owner.collection, 'tours')
  await payload.delete({ collection: 'site-memberships', id: grants[0].id, user: admin, overrideAccess: false })
  assert.equal((await http('/api/editorial/workspace?siteId=ter10-en', tokens[0])).status, 403)
  // Restore this explicit disposable grant for the subsequent browser journey.
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: editor.id, site: sites[0].id, role: 'editor' } })
  // A second genuinely authorized site for browser navigation-loss tests.
  const sandbox = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: 'ter10-sandbox', name: 'Editorial sandbox', primaryLocale: 'en', market: 'global', status: 'active' } })
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: editor.id, site: sandbox.id, role: 'editor' } })
  const sandboxReview = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: reviewer.id, site: sandbox.id, role: 'editor' } })
  const reviewerWorkspace = await http('/api/editorial/workspace?siteId=ter10-sandbox', tokens[1])
  assert.equal(reviewerWorkspace.status, 200)
  const reviewerSites = (await reviewerWorkspace.json()).sites as { site_id: string; roles: string[] }[]
  assert.deepEqual(reviewerSites.find(site => site.site_id === 'ter10-en')?.roles, ['reviewer'])
  assert.deepEqual(reviewerSites.find(site => site.site_id === 'ter10-sandbox')?.roles, ['editor'])
  await payload.delete({ collection: 'site-memberships', id: sandboxReview.id, user: admin, overrideAccess: false })
  assert.equal((await http('/api/editorial/workspace?siteId=ter10-sandbox', tokens[1])).status, 403)
  assert.equal((await http('/api/editorial/workspace?siteId=ter10-en', tokens[1])).status, 200)
  console.log('TER-10 workspace: authenticated editor/reviewer/publisher admin route, site-filtered fields/data, route conflict feedback, revocation passed')
  await verifyPublicContract({ payload, base: rest, token: tokens[0], actors: { editor, reviewer, publisher },
    create: (type, content) => call(editor, type, { action: 'create', siteId: 'ter10-en', content }), publish })
  await verifyPolicies(payload, rest, tokens[0], admin, editor, reviewer, publisher, sandbox.id)

  // TER-13 market homes. The web consumes the governed /public/v1/content read at each market root.
  const markets = [
    { siteId: 'illapa-en', locale: 'en' },
    { siteId: 'illapa-es', locale: 'es' },
    { siteId: 'illapa-pt', locale: 'pt' },
  ] as const
  const homeURL = (siteId: string, pathname = '/') => '/public/v1/content?' + new URLSearchParams({ siteId, pathname })
  const publicHome = async (siteId: string) => {
    const response = await http(homeURL(siteId))
    if (response.status === 404) return null
    assert.equal(response.status, 200)
    return response.json() as Promise<{ collection: string; siteId: string; pathname: string; title: string; summary: string
      seo: { title: string; description: string }; details: { pageKind: string } }>
  }
  for (const query of ['', '?siteId=illapa-en', '?siteId=INVALID&pathname=/', '?siteId=illapa-en&pathname=/a/../b',
    '?siteId=illapa-en&siteId=illapa-es&pathname=/']) {
    assert.equal((await http('/public/v1/content' + query)).status, 400, query)
  }

  const publicContents = markets.map(({ locale }) => ({
    title: `Public home ${locale}`, summary: `Public summary ${locale}`,
    seo: { title: `Public SEO title ${locale}`, description: `Public SEO description ${locale}` },
  }))
  const homeGrants: (string | number)[] = []
  for (const [index, { siteId, locale }] of markets.entries()) {
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
      data: { siteId, name: siteId, primaryLocale: locale, market: 'global', status: 'active',
        domains: [{ hostname: `${siteId}.example.test`, verificationStatus: 'pending' }] } })
    for (const [position, role] of (['editor', 'reviewer', 'publisher'] as const).entries()) {
      homeGrants.push((await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
        data: { user: users[position].id, site: site.id, role } })).id)
    }
    const content = publicContents[index]
    const draft = await call(editor, 'pages', { action: 'create', siteId, content: fixture('pages', '/', {
      ...content, seo: { ...content.seo, indexIntent: 'index' },
    }) })
    assert.equal(await publicHome(siteId), null, 'a draft is never public')
    await publish('pages', draft)
    await call(editor, 'pages', action('edit', draft, { title: 'Unpublished title sentinel' }))
    const published = await publicHome(siteId)
    assert.ok(published, siteId)
    assert.deepEqual(
      { collection: published.collection, siteId: published.siteId, pathname: published.pathname, pageKind: published.details.pageKind,
        title: published.title, summary: published.summary, seo: { title: published.seo.title, description: published.seo.description } },
      { collection: 'pages', siteId, pathname: '/', pageKind: 'home', ...content },
      'the public read exposes only the published snapshot')
    assert.equal((await http(`/api/pages/${draft.id}?draft=true`)).status, 403)
    if (locale === 'pt') {
      await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
      assert.equal(await publicHome(siteId), null, 'an archived site is not public')
      assert.ok(await publicHome('illapa-en'), 'archiving one market does not affect another')
      await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'active' } })
    }
  }
  for (const { siteId } of markets) assert.equal((await publicHome(siteId))?.siteId, siteId)
  assert.equal(await publicHome('does-not-exist'), null)
  assert.equal((await http(homeURL('illapa-en', '/guides/'))).status, 404)
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    const response: Response = await fetch(rest + homeURL('illapa-en'), { method })
    assert.equal(response.ok, false, method)
  }
  // The fixtures must not leak into later suites: the test actors stop seeing the market sites.
  for (const id of homeGrants) await payload.delete({ collection: 'site-memberships', id, user: admin, overrideAccess: false })
  console.log('TER-13 market homes: anonymous v1 read, market isolation, published snapshots and read-only endpoint passed')
} finally {
  if (fixtureOwner !== payload.db.pool) await fixtureOwner.end()
  await payload.destroy()
}
