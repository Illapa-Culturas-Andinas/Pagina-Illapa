import assert from 'node:assert/strict'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { pagePreview } from '../src/editorial/pagePreview'
import type { ContentType } from '../src/collections/content/fields'

export type PreviewDoc = { id: string; version: string; state: string }
type Call = (user: TypedUser, type: ContentType, input: unknown) => Promise<PreviewDoc>
type Create = (type: ContentType, pathname: string, extra?: Record<string, unknown>) => Promise<PreviewDoc>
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
}

const action = (action: string, doc: PreviewDoc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })

export async function verifyPagePreview({ payload, rest, tokens, users, admin, site, asset, related, create, call }: {
  payload: Payload
  rest: string
  tokens: string[]
  users: TypedUser[]
  admin: TypedUser
  site: { id: number }
  asset: number
  related: PreviewDoc
  create: Create
  call: Call
}) {
  const [editor, reviewer, publisher, outsider] = users
  const get = (doc: PreviewDoc, token?: string, siteId = 'ter10-en', version = doc.version) => fetch(rest +
    `/api/editorial/page-preview?siteId=${encodeURIComponent(siteId)}&id=${doc.id}&version=${encodeURIComponent(version)}`,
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
  let page = await create('pages', '/ter43-structural-preview/', { title: 'TER-43 structural preview fixture', sections })

  const anonymous = await get(page)
  privateHeaders(anonymous, 403)
  assert.ok(!(await anonymous.text()).includes('TER-43 structural'))
  privateHeaders(await get(page, tokens[3]), 403)
  privateHeaders(await get(page, tokens[0], 'ter10-other'), 403)
  privateHeaders(await get(page, tokens[0], 'ter10-en', '999999999'), 409)
  const malformed = await fetch(rest + `/api/editorial/page-preview?siteId=ter10-en&id=${page.id}&version=${page.version}&version=${page.version}`,
    { headers: { authorization: 'JWT ' + tokens[0] } })
  privateHeaders(malformed, 400)

  const adminLogin = await fetch(rest + '/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'ter10-admin@example.test', password }) })
  assert.equal(adminLogin.status, 200)
  const adminToken = (await adminLogin.json()).token as string
  privateHeaders(await get(page, adminToken), 403)

  const temporary = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: outsider.id, site: site.id, role: 'editor' } })
  privateHeaders(await get(page, tokens[3]), 200)
  await payload.delete({ collection: 'site-memberships', id: temporary.id, user: admin, overrideAccess: false })
  privateHeaders(await get(page, tokens[3]), 403)

  // A locked user loses the preview and the private bytes immediately.
  await payload.db.pool.query("UPDATE users SET lock_until=now()+interval '1 hour' WHERE id=$1", [editor.id])
  try { privateHeaders(await get(page, tokens[0]), 403) }
  finally { await payload.db.pool.query('UPDATE users SET lock_until=NULL WHERE id=$1', [editor.id]) }

  // Revocation that commits while content is being read must not be answered with content.
  const racing = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: outsider.id, site: site.id, role: 'editor' } })
  const request = Object.assign(await createLocalReq({ user: outsider }, payload), {
    url: `http://localhost/api/editorial/page-preview?siteId=ter10-en&id=${page.id}&version=${page.version}`,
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
    const raced = await pagePreview(request)
    assert.ok(revoked, 'the revocation happened during the preview read')
    assert.equal(raced.status, 403)
    assert.ok(!(await raced.text()).includes('TER-43 structural'))
    // A lookup that never settles still ends in a bounded, private failure.
    payload.findVersions = new Proxy(findVersions, { apply: () => new Promise<never>(() => {}) })
    const owner = Object.assign(await createLocalReq({ user: editor }, payload), { url: request.url,
      headers: new Headers({ authorization: 'JWT ' + tokens[0] }) })
    const started = Date.now()
    privateHeaders(await pagePreview(owner, 500), 503)
    assert.ok(Date.now() - started < 10000)
    // A lookup that settles after the response starts nothing else.
    let release: () => void = () => {}
    let reads = 0
    payload.findVersions = new Proxy(findVersions, { async apply(target, thisArg, args) {
      await new Promise<void>(resolve => { release = resolve })
      return Reflect.apply(target, thisArg, args)
    } })
    const findByID = payload.findByID
    payload.findByID = new Proxy(findByID, { apply(target, thisArg, args) { reads++; return Reflect.apply(target, thisArg, args) } })
    try {
      privateHeaders(await pagePreview(owner, 500), 503)
      release()
      await new Promise(resolve => setTimeout(resolve, 1500))
      assert.equal(reads, 0, 'abandoned preview work must not continue to related documents')
    } finally { payload.findByID = findByID }
  } finally { payload.findVersions = findVersions }

  for (const token of tokens.slice(0, 3)) {
    const response = await get(page, token)
    privateHeaders(response, 200)
    const preview = await response.json()
    assert.equal(preview.siteId, 'ter10-en')
    assert.equal(preview.id, page.id)
    assert.equal(preview.version, page.version)
    assert.equal(preview.state, 'draft')
    assert.equal(preview.title, 'TER-43 structural preview fixture')
    assert.deepEqual(preview.sections.map((block: { type: string }) => block.type), ['prose', 'selection', 'governed-image', 'hero', 'cta', 'gallery'])
    assert.deepEqual(preview.sections.map((block: { index: number }) => block.index), [0, 1, 2, 3, 4, 5])
    const serialized = JSON.stringify(preview)
    assert.ok(serialized.includes('<script>window.__ter43=1</script>'), 'hostile text is data only; the browser test proves it remains inert')
    assert.ok(!serialized.includes('/public/v1/'))
    assert.ok(!serialized.includes('Other site private home'))
    const images = [preview.sections[2].image, preview.sections[3].image, ...preview.sections[5].items.map((item: { image: unknown }) => item.image)]
    for (const image of images) assert.match(image.url, /^\/assets\/[0-9a-f-]{36}\/card\?preview=1$/)
    assert.ok(preview.sections[0].diagnostics.some((item: { code: string }) => item.code === 'link-unpublished'))
    assert.ok(preview.sections[1].diagnostics.some((item: { code: string }) => item.code === 'link-unpublished'))
    assert.ok(preview.sections[4].diagnostics.some((item: { code: string }) => item.code === 'link-unpublished'))
    const bytes = await fetch(rest + images[0].url, { headers: { authorization: 'JWT ' + token } })
    assert.equal(bytes.status, 200)
    assert.equal(bytes.headers.get('content-type'), 'image/webp')
    assert.match(bytes.headers.get('cache-control') ?? '', /no-store/)
    assert.equal(bytes.headers.get('x-robots-tag'), 'noindex, nofollow')
    assert.ok((await bytes.arrayBuffer()).byteLength > 0)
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
  assert.equal((await published.json()).state, 'published', 'the ledger version remains readable after the native publish revision')

  const reordered = await call(editor, 'pages', action('edit', page, { sections: [...sections].reverse() }))
  privateHeaders(await get(page, tokens[0]), 409)
  const current = await get(reordered, tokens[0])
  privateHeaders(current, 200)
  const currentBody = await current.json()
  assert.equal(currentBody.state, 'draft')
  assert.deepEqual(currentBody.sections.map((block: { type: string }) => block.type), [...sections].reverse().map(block => block.blockType))
  page = reordered

  await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  privateHeaders(await get(page, tokens[0]), 403)
  await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'active' } })
  privateHeaders(await get(page, tokens[0]), 200)
  console.log('TER-43 HTTP: exact saved six-block preview, private headers/assets, all editorial states and persistent order passed; anonymous, foreign, revoked, admin-only, stale and archived denied')
  return page
}

export async function verifyWithdrawnPagePreview(rest: string, token: string, page: PreviewDoc) {
  const response = await fetch(rest + `/api/editorial/page-preview?siteId=ter10-en&id=${page.id}&version=${page.version}`,
    { headers: { authorization: 'JWT ' + token } })
  privateHeaders(response, 200)
  const preview = await response.json()
  // The saved order is reversed after the reordering check.
  const imageBlocks = preview.sections.filter((block: { type: string }) => ['governed-image', 'hero', 'gallery'].includes(block.type))
  assert.equal(imageBlocks.length, 3)
  assert.ok(!JSON.stringify(preview).includes('/assets/'), 'withdrawn media emits no private URL')
  for (const block of imageBlocks) assert.ok(block.diagnostics.some((item: { code: string }) => item.code === 'media-withdrawn'))
  console.log('TER-43 HTTP: withdrawn media remains visible only as per-block diagnostics, with no bytes or URL')
}
