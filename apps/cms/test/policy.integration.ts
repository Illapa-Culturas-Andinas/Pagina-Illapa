import assert from 'node:assert/strict'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { editorialFields } from '../src/collections/content/fields'
import { editorialCommand } from '../src/editorial/workflow'

export async function verifyPolicies(payload: Payload, base: string, token: string, admin: TypedUser,
  editor: TypedUser, reviewer: TypedUser, publisher: TypedUser, site: number) {
  const siteKey = 'ter10-sandbox'
  const model = 'tags'
  const fields = editorialFields(model).map(f => 'name' in f ? f.name : '')
  const grant = (user: TypedUser, role: 'reviewer' | 'publisher') => payload.create({ collection: 'site-memberships',
    user: admin, overrideAccess: false, data: { user: user.id, site, role } })
  const delegate = (user: TypedUser, decision: 'grant' | 'revoke') => payload.create({
    collection: 'policy-delegations', user: admin, data: { user: user.id, decision, siteKey } })
  const policy = (revision: number, reviewers: number, user = editor, scope = siteKey) => payload.create({
    collection: 'editorial-policies', user, data: { siteKey: scope, model, revision, reviewers, independentPublisher: true } })
  const post = (path: string, data: object) => fetch(base + '/api/' + path, { method: 'POST',
    headers: { authorization: 'JWT ' + token, 'content-type': 'application/json' }, body: JSON.stringify(data) })
  await assert.rejects(() => delegate(admin, 'grant'))
  await assert.rejects(() => policy(1, 2))
  const other = await policy(1, 3, admin, 'ter10-other')
  await delegate(editor, 'grant')
  const hidden = await payload.find({ collection: 'editorial-policies', user: editor, overrideAccess: true,
    where: { id: { equals: other.id } } })
  assert.equal(hidden.totalDocs, 0)
  assert.equal((await post('editorial-policies', { siteKey: 'ter10-en', model, revision: 1, reviewers: 1 })).status, 403)
  await assert.rejects(() => policy(1, 1, editor, 'ter10-en'))
  const race = await Promise.allSettled([policy(1, 2), policy(1, 2)])
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  const cleanup = [await grant(editor, 'reviewer')]
  const first = await grant(reviewer, 'reviewer')
  cleanup.push(await grant(publisher, 'reviewer'))
  cleanup.push(await grant(publisher, 'publisher'))
  const call = async (user: TypedUser, input: object) => editorialCommand(await createLocalReq({ user }, payload), model, fields, input)
  const doc = await call(editor, { action: 'create', siteId: siteKey, content: { title: 'Policy test' } })
  const step = (user: TypedUser, action: string) => call(user, { action, id: doc.id, expectedVersion: doc.version })
  await step(editor, 'submit')
  await policy(2, 1)
  await delegate(editor, 'revoke')
  await assert.rejects(() => policy(3, 1))
  assert.equal((await post('editorial-policies', { siteKey, model, revision: 3, reviewers: 1 })).status, 403)
  await assert.rejects(() => step(editor, 'approve'))
  const votes = await Promise.allSettled([step(reviewer, 'approve'), step(reviewer, 'approve')])
  assert.equal(votes.filter(v => v.status === 'fulfilled' && v.value.state === 'in-review').length, 1)
  assert.equal(votes.filter(v => v.status === 'rejected').length, 1)
  assert.equal((await step(publisher, 'approve')).state, 'approved')
  await assert.rejects(() => step(publisher, 'publish'), /Independent publisher/)
  await payload.delete({ collection: 'site-memberships', user: admin, overrideAccess: false, id: first.id })
  await assert.rejects(() => step(publisher, 'publish'), /authority changed/)
  await step(editor, 'return')
  await step(editor, 'submit')
  cleanup.push(await grant(reviewer, 'reviewer'))
  assert.equal((await step(reviewer, 'approve')).state, 'approved')
  assert.equal((await step(publisher, 'publish')).state, 'published')
  const restricted = await payload.create({ collection: 'editorial-policies', user: admin,
    data: { siteKey, model, revision: 3, reviewers: 1, extraReviewerRole: 'publisher', reviewOnly: true } })
  await assert.rejects(() => payload.update({ collection: 'editorial-policies', id: restricted.id, user: admin,
    overrideAccess: true, data: { reviewOnly: false } }))
  const revised = await call(editor, { action: 'edit', id: doc.id, expectedVersion: doc.version, content: { title: 'Held' } })
  const held = (user: TypedUser, action: string) => call(user, { action, id: doc.id, expectedVersion: revised.version })
  await held(editor, 'submit')
  await assert.rejects(() => held(reviewer, 'approve'), /Recurso editorial no disponible\./)
  assert.equal((await held(publisher, 'approve')).state, 'approved')
  await assert.rejects(() => held(publisher, 'publish'), /does not allow publication/)
  for (const { id } of cleanup) await payload.delete({ collection: 'site-memberships', user: admin, overrideAccess: false, id })
  const immutable = (error: { code?: string; message?: string }) =>
    error.code === '42501' || error.code === '23514' && /immutable/.test(error.message ?? '')
  for (const table of ['editorial_policies', 'policy_delegations']) {
    await assert.rejects(() => payload.db.pool.query('UPDATE ' + table + ' SET actor=actor'), immutable)
    await assert.rejects(() => payload.db.pool.query('TRUNCATE ' + table + ' CASCADE'), immutable)
  }
  // Invalid input is a validation error, not a database failure.
  for (const reviewers of [0, 1.5, 9]) {
    assert.equal((await fetch(base + '/api/editorial-policies', { method: 'POST', headers: { authorization: 'JWT ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ siteKey, model, revision: 4, reviewers }) })).ok, false)
    await assert.rejects(() => payload.create({ collection: 'editorial-policies', user: admin, data: { siteKey, model, revision: 4, reviewers } }))
  }
  await assert.rejects(() => policy(1, 1, admin, 'ter10-unknown'), /Indique un sitio válido/)
  // Direct SQL that bypasses the hooks cannot mint authority.
  await assert.rejects(() => payload.db.pool.query(`INSERT INTO policy_delegations (site_key,user_id,decision,actor)
    VALUES ($1,$2,'grant',$3)`, [siteKey, publisher.id, editor.id]), /governance authority|attestation required/)
  await assert.rejects(() => payload.db.pool.query(`INSERT INTO editorial_policies (site_key,model,revision,reviewers,actor)
    VALUES ($1,$2,9,1,$3)`, [siteKey, model, editor.id]), /governance authority|attestation required/)
}
