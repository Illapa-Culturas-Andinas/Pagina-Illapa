import assert from 'node:assert/strict'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { settingsFields } from '../src/collections/SiteSettings'
import { editorialCommand } from '../src/editorial/workflow'

assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_ter10_test')
const payload = await getPayload({ config })
const fields = settingsFields().map(field => 'name' in field ? field.name : '')
try {
  const actor = async (role: string) => {
    const result = await payload.find({ collection: 'users', where: { email: { equals: `ter10-${role}@example.test` } } })
    assert.ok(result.docs[0])
    return { ...result.docs[0], collection: 'users' as const }
  }
  const [editor, reviewer, publisher, outsider] = await Promise.all(['editor', 'reviewer', 'publisher', 'outsider'].map(actor))
  const call = async (user: typeof editor, data: object) => editorialCommand(await createLocalReq({ user }, payload), 'site-settings', fields, data)
  const create = (siteId: string) => ({ action: 'create', siteId, content: { title: 'Settings fixture' } })
  const race = await Promise.allSettled([call(editor, create('ter10-en')), call(editor, create('ter10-en'))])
  const successes = race.filter(result => result.status === 'fulfilled')
  assert.equal(successes.length, 1)
  const doc = successes[0].value
  await call(outsider, create('ter10-other'))
  const update = { id: doc.id, expectedVersion: doc.version }
  await assert.rejects(() => call(outsider, { ...update, action: 'edit', content: { title: 'Forbidden' } }))
  const restricted = await payload.find({ collection: 'site-settings', user: outsider, overrideAccess: false, draft: true })
  assert.equal(restricted.totalDocs, 1)
  assert.notEqual(String(restricted.docs[0].id), doc.id)
  await assert.rejects(() => payload.update({ collection: 'site-settings', id: doc.id, overrideAccess: true, data: { title: 'Direct update' } }))
  const login = await fetch(process.env.CMS_TEST_REST_URL + '/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: editor.email, password: 'ter10-disposable-editorial-password' }) })
  assert.equal(login.status, 200)
  const token = (await login.json()).token
  const direct = await fetch(process.env.CMS_TEST_REST_URL + '/api/site-settings/' + doc.id, { method: 'PATCH', headers: { authorization: 'JWT ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Direct update' }) })
  assert.equal(direct.status, 403)
  const link = (id: number) => ({ mainNavigation: [{ label: 'Home', target: { relationTo: 'pages', value: id } }] })
  const other = await payload.find({ collection: 'pages', user: outsider, overrideAccess: false, draft: true })
  assert.ok(other.docs[0])
  await assert.rejects(() => call(editor, { ...update, action: 'edit', content: link(other.docs[0].id) }))
  const draft = await editorialCommand(await createLocalReq({ user: editor }, payload), 'pages', (await import('../src/collections/content/fields')).contentFields('pages').map(f => 'name' in f ? f.name : ''), { action: 'create', siteId: 'ter10-en', content: { title: 'Unpublished target' } })
  await assert.rejects(() => call(editor, { ...update, action: 'edit', content: link(Number(draft.id)) }))
  const published = await payload.find({ collection: 'pages', user: editor, overrideAccess: false, where: { _status: { equals: 'published' } } })
  assert.ok(published.docs[0])
  const edited = await call(editor, { ...update, action: 'edit', content: link(published.docs[0].id) })
  const links = async (slot: string) => (await payload.db.pool.query(`SELECT target_collection, target_id, field_path FROM content_links
    WHERE collection='site-settings' AND document_id=$1 AND slot=$2`, [doc.id, slot])).rows
  assert.deepEqual(await links('draft'), [{ target_collection: 'pages', target_id: String(published.docs[0].id), field_path: 'mainNavigation.target' }])
  const current = { ...update, expectedVersion: edited.version }
  await call(editor, { ...current, action: 'submit' })
  await assert.rejects(() => call(reviewer, { ...update, action: 'approve' }))
  await assert.rejects(() => call(editor, { ...current, action: 'approve' }))
  await call(reviewer, { ...current, action: 'approve' })
  await assert.rejects(() => call(reviewer, { ...current, action: 'publish' }))
  await call(publisher, { ...current, action: 'publish' })
  assert.deepEqual(await links('published'), await links('draft'))
} finally { await payload.destroy() }
