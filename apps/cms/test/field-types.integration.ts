import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type CollectionSlug, type Field } from 'payload'
import { editorialCollection } from '../src/editorial/collection'
import { editorialCommand } from '../src/editorial/workflow'
import { workspace } from '../src/editorial/workspace'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import config from './field-types.config'

for (const type of ['json', 'code', 'javascript', 'unknown']) {
  assert.throws(() => editorialCollection({ slug: 'invalid-samples', fields: [
    { name: 'rows', type: 'array', fields: [{ name: 'bad', type } as Field] },
  ] }), /Unsupported editorial field/)
}

const payload = await getPayload({ config })
try {
  const password = 'disposable-field-sample-password'
  const admin = { ...await provisionAdministrator(payload, 'fields-admin@example.test', password), collection: 'users' as const }
  const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: 'field-sample-site', name: 'Field samples', primaryLocale: 'en', market: 'global', status: 'active' } })
  async function member(role: 'editor' | 'reviewer' | 'publisher') {
    const user = await payload.create({ collection: 'users', user: admin, overrideAccess: false,
      data: { email: 'field-' + role + '@example.test', password, role: 'member' } })
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { site: site.id, user: user.id, role } })
    return { ...user, collection: 'users' as const }
  }
  const editor = await member('editor'), reviewer = await member('reviewer'), publisher = await member('publisher')
  const slug = 'field-samples' as CollectionSlug
  const fields = payload.collections[slug].config.custom?.illapaEditorial.contentFields
  const call = async (user: typeof editor, command: object) =>
    editorialCommand(await createLocalReq({ user }, payload), slug, fields, command)
  const create = (details: object) => call(editor, { action: 'create', siteId: site.siteId, content: { title: 'Measurement', details } })
  await assert.rejects(create({ checked: 'false', measurement: 1 }), /details.checked/)
  await assert.rejects(create({ checked: false, measurement: '1.5' }), /details.measurement/)
  const draft = await create({ checked: true })
  const target = { id: draft.id, expectedVersion: draft.version }
  await assert.rejects(call(editor, { action: 'submit', ...target }), /details.measurement/)
  const details = { checked: false, measurement: -1.75 }
  const edited = await call(editor, { action: 'edit', ...target, content: { details } })
  target.expectedVersion = edited.version
  await call(editor, { action: 'submit', ...target })
  await call(reviewer, { action: 'approve', ...target })
  await call(publisher, { action: 'publish', ...target })
  const doc = await payload.findByID({ collection: slug, id: draft.id, draft: false, user: editor, overrideAccess: false })
  assert.equal(Reflect.get(doc, '_status'), 'published')
  assert.deepEqual(Reflect.get(doc, 'details'), details)
  const req = await createLocalReq({ user: editor, urlSuffix: '/editorial/workspace?siteId=' + site.siteId + '&collection=field-samples' }, payload)
  const panel = await (await workspace(req)).json()
  const group = panel.fields.find((field: Field) => 'name' in field && field.name === 'details')
  assert.deepEqual(group.fields.map(({ type }: Field) => type), ['checkbox', 'number'])
  assert.deepEqual(group.fields[1], { name: 'measurement', type: 'number', required: true, min: -5, max: 5, step: 'any' })
  console.log('Private checkbox and decimal extension passed draft, review, approval, publication and workspace readback')
} finally { await payload.destroy() }
