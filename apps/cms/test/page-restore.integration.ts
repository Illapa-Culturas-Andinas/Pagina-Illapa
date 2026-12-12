/** HU-07 (RF-22) · Restaurar una versión publicada de una página, contra el
 * comando editorial y PostgreSQL reales, con el CMS como illapa_app.
 *
 * Comprueba que restaurar crea una versión nueva en borrador con el contenido
 * de la publicación elegida, que lo público no cambia hasta publicar, que la
 * ruta y la clasificación del borrador vigente se conservan, que el origen
 * queda registrado e inmutable, y las denegaciones: sin permiso, versión que no
 * es una publicación de esa página, revisión en curso, versión obsoleta y
 * huella alterada. Bases desechables; contenido sintético.
 *
 *   DATABASE_URL=<illapa_app> [CMS_TEST_OWNER_DATABASE_URL=<illapa_owner>] payload run test/page-restore.integration.ts
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type PayloadRequest, type TypedUser } from 'payload'
import pg from 'pg'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { workspace } from '../src/editorial/workspace'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_(disposable_[a-f0-9]{32}|profiles_test)$/, 'disposable database required')

const payload = await getPayload({ config })
const realm = 'rest-' + randomUUID().slice(0, 8)
const password = 'disposable-restore-password-' + realm
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const heading = (text: string) => ({ blockType: 'heading', level: '2', text })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError ? error.status : 500 } }
type Doc = { id: string; version: string; state: string }

try {
  assert.equal((await payload.db.pool.query('SELECT current_user AS u')).rows[0].u, 'illapa_app')
  const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
  const person = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const [editor, reviewer, publisher, outsider] = [await person('editor'), await person('reviewer'), await person('publisher'), await person('outsider')]
  const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: `${realm}-es`, name: 'Restaurar ES', primaryLocale: 'es', market: 'global', status: 'active' } })
  for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
  }

  const call = async (user: TypedUser, slug: 'pages' | 'categories', input: object) =>
    editorialCommand(await createLocalReq({ user }, payload), slug, payload.collections[slug].config.custom?.illapaEditorial.contentFields, input) as Promise<Doc>
  const step = (name: string, doc: { id: string; version: string }, extra: object = {}) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...extra })
  const publish = async (doc: Doc) => { await call(editor, 'pages', step('submit', doc)); await call(reviewer, 'pages', step('approve', doc)); return call(publisher, 'pages', step('publish', doc)) }
  const working = (id: string) => payload.findByID({ collection: 'pages', id, draft: true, overrideAccess: true, depth: 0 }) as unknown as Promise<Record<string, unknown>>
  const live = (id: string) => payload.findByID({ collection: 'pages', id, draft: false, overrideAccess: true, depth: 0 }) as unknown as Promise<Record<string, unknown>>
  const texts = (doc: Record<string, unknown>) => (doc.sections as { text?: string }[] | null ?? []).map(row => row.text)
  const seo = (title: string) => ({ title, description: 'Descripción ' + title, indexIntent: 'noindex' })

  // Dos publicaciones y un borrador posterior, con ruta distinta a la de la primera publicación.
  const created = await call(editor, 'pages', { action: 'create', siteId: site.siteId, content: { title: 'Puno uno', slug: 'puno', summary: 'Resumen uno',
    body: rich('Cuerpo uno'), seo: seo('Puno uno'), sections: [heading('Lago'), heading('Islas')] } })
  const first = await publish(created)
  const firstPath = (await live(first.id)).pathname
  const second = await publish(await call(editor, 'pages', step('edit', first, { content: { title: 'Puno dos', summary: 'Resumen dos', seo: seo('Puno dos'), sections: [heading('Solo dos')] } })))
  const draft = await call(editor, 'pages', step('edit', second, { content: { title: 'Puno tres', slug: 'puno-nuevo', sections: [heading('Tres')],
    routeChange: { reason: 'Cambio de nombre', decision: 'replace', note: 'Sin impacto en enlaces externos' } } }))
  const draftPath = (await working(draft.id)).pathname
  assert.notEqual(draftPath, firstPath, 'el borrador vigente cambió de ruta')
  const other = await publish(await call(editor, 'pages', { action: 'create', siteId: site.siteId, content: { title: 'Cusco', slug: 'cusco', summary: 'Resumen', body: rich('Cuerpo'), seo: seo('Cusco') } }))

  // 1. Denegaciones: nada de esto crea versiones.
  const restore = (user: TypedUser, doc: { id: string; version: string }, version: unknown, extra: object = {}) => call(user, 'pages', step('restore', doc, { version, ...extra }))
  assert.equal(await status(restore(outsider, draft, first.version)), 403, 'sin pages.update')
  assert.equal(await status(restore(reviewer, draft, first.version)), 403, 'revisar no es editar')
  assert.equal(await status(restore(editor, draft, draft.version)), 409, 'la versión vigente no se restaura sobre sí misma')
  assert.equal(await status(restore(editor, draft, '999999')), 404, 'versión inexistente')
  assert.equal(await status(restore(editor, draft, other.version)), 404, 'publicación de otra página')
  assert.equal(await status(restore(editor, draft, 'abc')), 400)
  assert.equal(await status(restore(editor, draft, undefined)), 400)
  assert.equal(await status(restore(editor, draft, first.version, { content: { title: 'Inyectado' } })), 400, 'el contenido no lo aporta quien llama')
  assert.equal(await status(restore(editor, { id: draft.id, version: second.version }, first.version)), 409, 'versión esperada obsoleta')
  assert.equal(await status(call(editor, 'categories', { action: 'restore', id: '1', expectedVersion: '1', version: '1' })), 400, 'solo páginas')
  // Una versión guardada pero nunca publicada no es un origen válido.
  const unpublished = await call(editor, 'pages', step('edit', draft, { content: { summary: 'Nunca publicada' } }))
  assert.equal(await status(restore(editor, unpublished, draft.version)), 404, 'un borrador anterior no es una publicación')
  // Con una revisión en curso hay que devolver a borrador antes.
  const inReview = await call(editor, 'pages', step('submit', unpublished))
  assert.equal(inReview.state, 'in-review')
  assert.equal(await status(restore(editor, inReview, first.version)), 409, 'revisión en curso')
  const returned = await call(editor, 'pages', step('return', inReview))
  assert.equal((await working(draft.id)).title, 'Puno tres', 'ninguna denegación cambió el borrador')

  // 2. Restaurar la primera publicación: versión nueva en borrador con su contenido.
  const restored = await restore(editor, returned, first.version)
  assert.equal(restored.state, 'draft')
  assert.equal(restored.id, draft.id)
  assert.ok(Number(restored.version) > Number(returned.version), 'versión nueva')
  const now = await working(draft.id)
  assert.equal(now.title, 'Puno uno')
  assert.equal(now.summary, 'Resumen uno')
  assert.deepEqual(texts(now), ['Lago', 'Islas'])
  assert.equal((now.seo as { title: string }).title, 'Puno uno')
  assert.equal(now.slug, 'puno-nuevo', 'el slug del borrador vigente se conserva')
  assert.equal(now.pathname, draftPath, 'la ruta del borrador vigente se conserva')
  // Lo público no cambia hasta publicar.
  const published = await live(draft.id)
  assert.equal(published.title, 'Puno dos')
  assert.deepEqual(texts(published), ['Solo dos'])
  assert.equal(published.pathname, firstPath)

  // 3. Evidencia: evento `edit` y origen registrado; el historial lo muestra.
  const { rows: events } = await payload.db.pool.query(`SELECT action, actor_id FROM editorial_events WHERE collection='pages' AND document_id=$1 AND version_id=$2`, [draft.id, restored.version])
  assert.deepEqual(events, [{ action: 'edit', actor_id: editor.id }])
  const { rows: origins } = await payload.db.pool.query(`SELECT r.source_version_id, r.actor_id, r.source_content_hash = v.content_hash AS same_hash FROM editorial_restorations r
    JOIN editorial_revisions v ON v.collection=r.collection AND v.document_id=r.document_id AND v.version_id=r.source_version_id
    WHERE r.collection='pages' AND r.document_id=$1 AND r.version_id=$2`, [draft.id, restored.version])
  assert.deepEqual(origins, [{ source_version_id: first.version, actor_id: editor.id, same_hash: true }])
  const req = await createLocalReq({ user: editor, req: { headers: new Headers({ host: '127.0.0.1:3001' }) } as Partial<PayloadRequest>,
    urlSuffix: '/editorial/workspace?' + new URLSearchParams({ siteId: site.siteId, collection: 'pages', id: draft.id }) }, payload)
  const history = ((await (await workspace(req)).json()) as { history: { version_id: string; action: string; restored_from: string | null }[] }).history
  assert.equal(history[0].version_id, restored.version)
  assert.equal(history[0].restored_from, first.version)
  assert.equal(history.filter(event => event.restored_from).length, 1, 'solo la edición restaurada lleva origen')

  // 4. La evidencia es de solo inserción y su origen debe ser una publicación de la misma página.
  const denied = async (text: string, values: unknown[]) => { try { await payload.db.pool.query(text, values); return null } catch (error) { return (error as { code?: string }).code ?? 'error' } }
  assert.equal(await denied(`UPDATE editorial_restorations SET source_version_id=$2 WHERE document_id=$1`, [draft.id, second.version]), '23514')
  assert.equal(await denied(`DELETE FROM editorial_restorations WHERE document_id=$1`, [draft.id]), '23514')
  const insert = `INSERT INTO editorial_restorations (collection, document_id, version_id, source_version_id, source_content_hash, actor_id)
    SELECT 'pages', $1, $2, $3, content_hash, $4 FROM editorial_revisions WHERE collection='pages' AND document_id=$1 AND version_id=$3`
  assert.equal(await denied(insert, [draft.id, returned.version, draft.version, editor.id]), '23514', 'el origen no es una publicación')
  assert.equal(await denied(insert, [draft.id, second.version, first.version, outsider.id]), '23514', 'quien restaura no es el autor de la versión')
  assert.equal((await payload.db.pool.query('SELECT count(*)::integer AS n FROM editorial_restorations WHERE document_id=$1', [draft.id])).rows[0].n, 1)

  // 5. El borrador restaurado sigue el flujo normal y, publicado, es lo que ve el público.
  const republished = await publish(restored)
  assert.equal(republished.state, 'published')
  const final = await live(draft.id)
  assert.equal(final.title, 'Puno uno')
  assert.deepEqual(texts(final), ['Lago', 'Islas'])
  // Desde «publicada» también se puede restaurar, incluida una versión que a su vez fue restaurada.
  const again = await restore(editor, republished, second.version)
  assert.equal((await working(draft.id)).title, 'Puno dos')
  assert.equal((await live(draft.id)).title, 'Puno uno')

  // 6. Huella alterada: una publicación cuyo contenido ya no coincide con lo registrado no se restaura.
  if (process.env.CMS_TEST_OWNER_DATABASE_URL) {
    const owner = new pg.Client({ connectionString: process.env.CMS_TEST_OWNER_DATABASE_URL })
    await owner.connect()
    try {
      await owner.query(`UPDATE _pages_v SET version_title = 'Alterada' WHERE id = $1`, [Number(first.version)])
      assert.equal(await status(restore(editor, again, first.version)), 409, 'huella alterada')
      await owner.query(`UPDATE _pages_v SET version_title = 'Puno uno' WHERE id = $1`, [Number(first.version)])
      assert.equal((await restore(editor, again, first.version)).state, 'draft', 'con la huella íntegra vuelve a poder restaurarse')
    } finally { await owner.end() }
  }
  console.log('HU-07: restaurar una versión publicada (borrador nuevo, público intacto, evidencia y denegaciones) passed')
} finally {
  await payload.destroy()
}
process.exit(0)
