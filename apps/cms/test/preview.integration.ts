/** HU-04 (RF-12) · Vista previa del borrador, contra los endpoints, la
 * proyección y PostgreSQL reales, con el CMS como illapa_app.
 *
 * Comprueba que un token válido devuelve la última versión guardada (publicada
 * o no) sin cambiar lo público, y que el token no congela la autorización: al
 * caducar, al usarse en otro sitio, al retirarse la membresía del actor o al
 * archivarse el sitio, la respuesta es el mismo 404. Bases desechables.
 *
 *   DATABASE_URL=<illapa_app> payload run test/preview.integration.ts
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createLocalReq, getPayload, type PayloadRequest, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { previewEndpoints } from '../src/editorial/preview/endpoints'
import { previewExpiry, signPreview } from '../src/editorial/preview/token'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_(disposable_[a-f0-9]{32}|profiles_test)$/, 'disposable database required')

const payload = await getPayload({ config })
const realm = 'prev-' + randomUUID().slice(0, 8)
const password = 'disposable-preview-password-' + realm
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
type Doc = { id: string; version: string; state: string }

try {
  const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
  const person = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const [editor, reviewer, publisher] = [await person('editor'), await person('reviewer'), await person('publisher')]
  const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: `${realm}-es`, name: 'Vista previa ES', primaryLocale: 'es', market: 'global', status: 'active' } })
  const other = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: `${realm}-pt`, name: 'Vista previa PT', primaryLocale: 'pt', market: 'global', status: 'active' } })
  const memberships: Record<string, number | string> = {}
  for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    memberships[role] = (await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })).id
  }
  const call = async (user: TypedUser, input: object) =>
    editorialCommand(await createLocalReq({ user }, payload), 'pages', payload.collections.pages.config.custom?.illapaEditorial.contentFields, input) as Promise<Doc>
  const step = (name: string, doc: Doc, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const content = (title: string, slug: string) => ({ title, slug, summary: 'Resumen ' + title, body: rich('Cuerpo ' + title), seo: { title, description: 'Descripción ' + title, indexIntent: 'noindex' } })

  // Una página publicada con un borrador posterior y otra que nunca se publicó.
  let page = await call(editor, { action: 'create', siteId: site.siteId, content: content('Publicada', 'publicada') })
  await call(editor, step('submit', page)); await call(reviewer, step('approve', page)); page = await call(publisher, step('publish', page))
  const draft = await call(editor, step('edit', page, { title: 'Borrador posterior' }))
  const fresh = await call(editor, { action: 'create', siteId: site.siteId, content: content('Nunca publicada', 'nueva') })

  const handler = (path: string) => previewEndpoints.find(endpoint => endpoint.path === path)!.handler
  const secret = payload.config.secret
  const token = (documentId: string, extra: Partial<{ siteId: string; actorId: string; exp: number }> = {}) =>
    signPreview(secret, { purpose: 'page', siteId: site.siteId, documentId, actorId: String(editor.id), exp: previewExpiry(300), ...extra })
  const read = async (value: string | null, siteId: string = site.siteId) => {
    const headers = new Headers({ host: '127.0.0.1:3001' })
    if (value) headers.set('x-illapa-preview-token', value)
    const req = await createLocalReq({ req: { headers } as Partial<PayloadRequest>, urlSuffix: '/editorial/preview-page?' + new URLSearchParams({ siteId }) }, payload)
    const response = await handler('/editorial/preview-page')(req)
    return { status: response.status, headers: response.headers, body: await response.text() }
  }

  // 1. Token válido: la última versión guardada, con cabeceras privadas.
  const shown = await read(token(draft.id))
  assert.equal(shown.status, 200, shown.body)
  assert.match(shown.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(shown.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.equal(shown.headers.get('referrer-policy'), 'no-referrer')
  const preview = JSON.parse(shown.body) as { kind: string; draft: { documentId: string; versionId: string; state: string }; unpublishedMedia: number; page: { title: string; siteId: string } }
  assert.equal(preview.kind, 'illapa-preview')
  assert.deepEqual(preview.draft, { documentId: draft.id, versionId: draft.version, state: 'draft' })
  assert.equal(preview.page.title, 'Borrador posterior')
  assert.equal(preview.page.siteId, site.siteId)
  assert.equal(preview.unpublishedMedia, 0)
  // Una página que nunca se publicó también se previsualiza.
  const never = await read(token(fresh.id))
  assert.equal(never.status, 200, never.body)
  assert.equal((JSON.parse(never.body) as typeof preview).page.title, 'Nunca publicada')

  // 2. Fallos de token: siempre el mismo 404, sin distinguir el motivo.
  const denied = [
    await read(null), await read('v1.abc.' + 'A'.repeat(43)), await read(token(draft.id).slice(0, -2) + 'AA'),
    await read(token(draft.id, { exp: Math.floor(Date.now() / 1000) - 1 })), await read(token(draft.id), other.siteId),
    await read(token(draft.id, { siteId: other.siteId }), other.siteId), await read(token(draft.id, { actorId: String(999999) })),
    await read(signPreview(secret, { purpose: 'image', siteId: site.siteId, mediaId: '1', variant: 'card', exp: previewExpiry(300) })),
    await read(signPreview('otro-secreto-de-al-menos-16', { purpose: 'page', siteId: site.siteId, documentId: draft.id, actorId: String(editor.id), exp: previewExpiry(300) })),
  ]
  for (const response of denied) assert.equal(response.status, 404, response.body)
  assert.equal(new Set(denied.map(response => response.body)).size, 1, 'el 404 no distingue el motivo')
  for (const response of denied) assert.ok(!response.body.includes('Borrador posterior'))
  // Un documento inexistente con token válido no revela nada distinto de «no se puede mostrar».
  assert.notEqual((await read(token('999999'))).status, 200)

  // 3. El token no congela la autorización: sin membresía deja de valer, aunque no haya caducado.
  const live = token(draft.id)
  assert.equal((await read(live)).status, 200)
  await payload.delete({ collection: 'site-memberships', id: memberships.editor, user: admin, overrideAccess: false })
  assert.equal((await read(live)).status, 404, 'membresía retirada')
  memberships.editor = (await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: editor.id, site: site.id, role: 'editor' } })).id
  assert.equal((await read(live)).status, 200, 'restituida la membresía vuelve a valer')

  // 4. Lo público no cambió: sigue la publicación, y la página nueva no existe para el público.
  const published = await payload.findByID({ collection: 'pages', id: page.id, draft: false, overrideAccess: true, depth: 0 }) as unknown as { title: string; pathname: string }
  assert.equal(published.title, 'Publicada')
  const freshDoc = await payload.findByID({ collection: 'pages', id: fresh.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { pathname: string }
  const { rows: claims } = await payload.db.pool.query(`SELECT count(*)::integer AS n FROM route_claims WHERE site_id=$1 AND pathname=$2 AND state='published'`, [site.id, freshDoc.pathname])
  assert.equal(claims[0].n, 0, 'la vista previa no publica nada')

  // 5. Sin sesión no se acuñan tokens.
  const anonymous = await createLocalReq({ req: { headers: new Headers({ host: '127.0.0.1:3001' }) } as Partial<PayloadRequest>,
    urlSuffix: '/editorial/preview-link?' + new URLSearchParams({ siteId: site.siteId, id: draft.id }) }, payload)
  assert.equal((await handler('/editorial/preview-link')(anonymous)).status, 403)
  // Con sesión pero sin la web del sitio registrada: 409 con el motivo, sin token.
  const linked = await createLocalReq({ user: editor, req: { headers: new Headers({ host: '127.0.0.1:3001' }) } as Partial<PayloadRequest>,
    urlSuffix: '/editorial/preview-link?' + new URLSearchParams({ siteId: site.siteId, id: draft.id }) }, payload)
  const link = await handler('/editorial/preview-link')(linked)
  assert.equal(link.status, 409)
  assert.equal(link.headers.get('location'), null)
  // Quien no puede leer el sitio no obtiene enlace (mismo 403 que un sitio inexistente).
  const outsider = await person('outsider')
  for (const siteId of [site.siteId, 'no-existe']) {
    const req = await createLocalReq({ user: outsider, req: { headers: new Headers({ host: '127.0.0.1:3001' }) } as Partial<PayloadRequest>,
      urlSuffix: '/editorial/preview-link?' + new URLSearchParams({ siteId, id: draft.id }) }, payload)
    assert.equal((await handler('/editorial/preview-link')(req)).status, 403)
  }

  // 6. Sitio archivado: ni la vista previa con un token aún vigente.
  await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  assert.equal((await read(live)).status, 404, 'sitio archivado')
  console.log('HU-04: vista previa del borrador (token válido, 404 uniforme, autorización revalidada, público intacto) passed')
} finally {
  await payload.destroy()
}
process.exit(0)
