import assert from 'node:assert/strict'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { draftDiagnostics } from '../src/editorial/draftDiagnostics'
import type { ContentType } from '../src/collections/content/fields'

export type DiagnosedDoc = { id: string; version: string; state: string }
type Call = (user: TypedUser, type: ContentType, input: unknown) => Promise<DiagnosedDoc>
type Create = (type: ContentType, pathname: string, extra?: Record<string, unknown>) => Promise<DiagnosedDoc>
const password = 'ter10-disposable-editorial-password'
const xss = '<img src=x onerror="window.__ter43=1"><script>window.__ter43=1</script>'
const paragraph = (children: unknown[]) => ({ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children })
const text = (value: string) => ({ type: 'text', version: 1, text: value, format: 0, detail: 0, mode: 'normal', style: '' })
const rich = (target: { relationTo: string; value: number }) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [
  paragraph([text(xss)]),
  paragraph([{ type: 'link', version: 3, direction: null, format: '', indent: 0,
    fields: { linkType: 'internal', newTab: false, doc: target }, children: [text('Internal identity link')] }]),
] } })

function privateHeaders(response: Response, status: number) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /private/)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.match(response.headers.get('vary') ?? '', /Cookie/)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
}

const action = (action: string, doc: DiagnosedDoc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })

export async function verifyDraftDiagnostics({ payload, fixtureOwner, rest, tokens, users, admin, site, asset, related, create, call }: {
  payload: Payload
  fixtureOwner: Payload['db']['pool']
  rest: string
  tokens: string[]
  users: TypedUser[]
  admin: TypedUser
  site: { id: number }
  asset: number
  related: DiagnosedDoc
  create: Create
  call: Call
}) {
  const [editor, reviewer, publisher, outsider] = users
  const get = (doc: DiagnosedDoc, token?: string, siteId = 'ter10-en', version = doc.version) => fetch(rest +
    `/api/editorial/draft-diagnostics?siteId=${encodeURIComponent(siteId)}&id=${doc.id}&version=${encodeURIComponent(version)}`,
    { headers: token ? { authorization: 'JWT ' + token } : {} })
  const draftTarget = await create('pages', '/ter43-unpublished-target/', { title: 'TER-43 unpublished target' })
  const target = { relationTo: 'pages', value: Number(draftTarget.id) }
  const publishedTarget = { relationTo: 'tours', value: Number(related.id) }
  const sections = [
    { blockType: 'prose', heading: `Structural prose ${xss}`, body: rich(target) },
    { blockType: 'selection', heading: 'Structural selection', items: [publishedTarget, target] },
    { blockType: 'governed-image', heading: 'Structural image', image: asset },
    { blockType: 'hero', heading: 'Structural hero', text: 'Hero support', image: asset },
    { blockType: 'cta', heading: 'Structural CTA', text: 'CTA support', label: 'Open draft target', target },
    { blockType: 'gallery', heading: 'Structural gallery', items: [{ image: asset, caption: 'First' }, { image: asset, caption: 'Second' }] },
  ]
  let page = await create('pages', '/ter43-draft-diagnostics/', { title: 'TER-43 draft diagnostics fixture', sections })

  const anonymous = await get(page)
  privateHeaders(anonymous, 403)
  assert.ok(!(await anonymous.text()).includes('TER-43 draft diagnostics'))
  privateHeaders(await get(page, tokens[3]), 403)
  privateHeaders(await get(page, tokens[0], 'ter10-other'), 403)
  privateHeaders(await get(page, tokens[0], 'ter10-en', '999999999'), 409)
  const malformed = await fetch(rest + `/api/editorial/draft-diagnostics?siteId=ter10-en&id=${page.id}&version=${page.version}&version=${page.version}`,
    { headers: { authorization: 'JWT ' + tokens[0] } })
  privateHeaders(malformed, 400)
  const retired = await fetch(rest + `/api/editorial/page-preview?siteId=ter10-en&id=${page.id}&version=${page.version}`,
    { headers: { authorization: 'JWT ' + tokens[0] } })
  assert.equal(retired.status, 404, 'the visual preview endpoint has no compatibility alias')

  const adminLogin = await fetch(rest + '/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'ter10-admin@example.test', password }) })
  assert.equal(adminLogin.status, 200)
  const adminToken = (await adminLogin.json()).token as string
  privateHeaders(await get(page, adminToken), 200)

  const temporary = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: outsider.id, site: site.id, role: 'editor' } })
  privateHeaders(await get(page, tokens[3]), 200)
  await payload.delete({ collection: 'site-memberships', id: temporary.id, user: admin, overrideAccess: false })
  privateHeaders(await get(page, tokens[3]), 403)

  // A locked user loses diagnostics immediately.
  await fixtureOwner.query("UPDATE users SET lock_until=now()+interval '1 hour' WHERE id=$1", [editor.id])
  try { privateHeaders(await get(page, tokens[0]), 403) }
  finally { await fixtureOwner.query('UPDATE users SET lock_until=NULL WHERE id=$1', [editor.id]) }

  // Revocation that commits while content is being read must not be answered with diagnostics.
  const racing = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: outsider.id, site: site.id, role: 'editor' } })
  const request = Object.assign(await createLocalReq({ user: outsider }, payload), {
    url: `http://localhost/api/editorial/draft-diagnostics?siteId=ter10-en&id=${page.id}&version=${page.version}`,
    headers: new Headers({ authorization: 'JWT ' + tokens[3] }),
  })
  const findVersions = payload.findVersions
  let revoked = false
  payload.findVersions = new Proxy(findVersions, { async apply(target, thisArg, args) {
    const result = await Reflect.apply(target, thisArg, args)
    if (!revoked) {
      revoked = true
      await payload.delete({ collection: 'site-memberships', id: racing.id, user: admin, overrideAccess: false })
    }
    return result
  } })
  try {
    const raced = await draftDiagnostics(request)
    assert.ok(revoked, 'the revocation happened during the diagnostic read')
    assert.equal(raced.status, 403)
    assert.ok(!(await raced.text()).includes('TER-43 draft diagnostics'))
    // A lookup that never settles still ends in a bounded, private failure.
    payload.findVersions = new Proxy(findVersions, { apply: () => new Promise<never>(() => {}) })
    const owner = Object.assign(await createLocalReq({ user: editor }, payload), { url: request.url,
      headers: new Headers({ authorization: 'JWT ' + tokens[0] }) })
    const started = Date.now()
    privateHeaders(await draftDiagnostics(owner, 500), 503)
    assert.ok(Date.now() - started < 10000)
    // A late lookup never starts a reference transaction after the initial authority read.
    let release: () => void = () => {}
    let transactions = 0
    payload.findVersions = new Proxy(findVersions, { async apply(target, thisArg, args) {
      await new Promise<void>(resolve => { release = resolve })
      return Reflect.apply(target, thisArg, args)
    } })
    const beginTransaction = payload.db.beginTransaction
    payload.db.beginTransaction = new Proxy(beginTransaction, { apply(target, thisArg, args) {
      transactions++
      return Reflect.apply(target, thisArg, args)
    } })
    try {
      privateHeaders(await draftDiagnostics(owner, 500), 503)
      release()
      await new Promise(resolve => setTimeout(resolve, 1500))
      assert.equal(transactions, 1, 'abandoned diagnostics stop after the initial guarded authority read')
    } finally { payload.db.beginTransaction = beginTransaction }
  } finally { payload.findVersions = findVersions }

  for (const token of tokens.slice(0, 3)) {
    const response = await get(page, token)
    privateHeaders(response, 200)
    const result = await response.json()
    assert.equal(result.siteId, 'ter10-en')
    assert.equal(result.id, page.id)
    assert.equal(result.collection, 'pages')
    assert.equal(result.version, page.version)
    assert.equal(result.state, 'draft')
    assert.equal(result.diagnostics.length, 3)
    assert.ok(result.diagnostics.every((item: { code: string }) => item.code === 'link-unpublished'))
    assert.ok(result.diagnostics.every((item: { path: string; severity: string; message: string }) =>
      item.path.length > 0 && item.severity === 'error' && item.message.length > 0))
    const serialized = JSON.stringify(result)
    assert.ok(!serialized.includes(xss), 'hostile editor text and HTML are not returned')
    assert.ok(!serialized.includes('/assets/'), 'diagnostics return no private media URL')
    assert.ok(!serialized.includes('/public/v1/'))
    assert.ok(!serialized.includes('Other site private home'))
    assert.ok(!Object.hasOwn(result, 'sections'))
    assert.ok(!Object.hasOwn(result, 'title'))
  }

  const publishableSections = [
    { ...sections[0], body: rich(publishedTarget) },
    { ...sections[1], items: [publishedTarget] },
    sections[2], sections[3], { ...sections[4], target: publishedTarget }, sections[5],
  ]
  const diagnosed = page
  page = await call(editor, 'pages', action('edit', page, { sections: publishableSections }))
  privateHeaders(await get(diagnosed, tokens[0]), 409)
  await call(editor, 'pages', action('submit', page))
  assert.equal((await (await get(page, tokens[1])).json()).state, 'in-review')
  await call(reviewer, 'pages', action('approve', page))
  assert.equal((await (await get(page, tokens[2])).json()).state, 'approved')
  page = await call(publisher, 'pages', action('publish', page))
  const published = await get(page, tokens[0])
  privateHeaders(published, 200)
  const publishedBody = await published.json()
  assert.equal(publishedBody.state, 'published', 'the ledger version remains diagnosable after the native publish revision')
  assert.deepEqual(publishedBody.diagnostics, [])

  const reordered = await call(editor, 'pages', action('edit', page, { sections: [...sections].reverse() }))
  privateHeaders(await get(page, tokens[0]), 409)
  const current = await get(reordered, tokens[0])
  privateHeaders(current, 200)
  const currentBody = await current.json()
  assert.equal(currentBody.state, 'draft')
  assert.deepEqual(currentBody.diagnostics.map((item: { code: string }) => item.code),
    ['link-unpublished', 'link-unpublished', 'link-unpublished'])
  assert.equal(currentBody.diagnostics[0].path, 'sections.target', 'CTA is diagnosed first after semantic reordering')
  assert.equal(currentBody.diagnostics[1].path, 'sections.items', 'selection follows CTA after semantic reordering')
  assert.match(currentBody.diagnostics[2].path, /^sections\.body\./, 'prose is diagnosed last after semantic reordering')
  const renamed = await call(editor, 'pages', action('edit', reordered, { pathname: '/ter43-draft-diagnostics-renamed/' }))
  const renamedBody = await (await get(renamed, tokens[0])).json()
  assert.deepEqual(renamedBody.diagnostics.filter((item: { code: string }) => item.code.startsWith('route-'))
    .map((item: { code: string }) => item.code), ['route-change-undocumented'], 'a moved published URL needs its decision before publishing')
  assert.ok(!JSON.stringify(renamedBody).includes('draft-diagnostics-renamed'), 'the unpublished pathname is not echoed')
  page = await call(editor, 'pages', action('edit', renamed, { pathname: '/ter43-draft-diagnostics/' }))
  assert.ok((await (await get(page, tokens[0])).json()).diagnostics.every((item: { code: string }) => !item.code.startsWith('route-')))

  await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  privateHeaders(await get(page, tokens[0]), 403)
  await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'active' } })
  privateHeaders(await get(page, tokens[0]), 200)
  console.log('TER-43 HTTP: exact saved metadata-only diagnostics, all editorial states and semantic order passed; explicit global administrators allowed; anonymous, foreign, revoked, stale, timeout and archived denied')
  return page
}

export async function verifyWithdrawnDraftDiagnostics(rest: string, token: string, page: DiagnosedDoc) {
  const response = await fetch(rest + `/api/editorial/draft-diagnostics?siteId=ter10-en&id=${page.id}&version=${page.version}`,
    { headers: { authorization: 'JWT ' + token } })
  privateHeaders(response, 200)
  const result = await response.json()
  const withdrawn = result.diagnostics.filter((item: { code: string }) => item.code === 'media-withdrawn')
  assert.equal(withdrawn.length, 4, 'governed image, hero and both gallery uses are diagnosed after withdrawal')
  assert.ok(withdrawn.every((item: { path: string }) => ['sections.image', 'sections.items.image'].includes(item.path)))
  assert.ok(!JSON.stringify(result).includes('/assets/'), 'withdrawn media emits no private URL or renderable data')
  console.log('TER-43 HTTP: withdrawn media remains visible only as field diagnostics, with no bytes, URL or block tree')
}
