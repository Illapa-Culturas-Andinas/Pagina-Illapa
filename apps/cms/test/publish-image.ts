import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { transitionMedia } from '../src/media/commands'

/** A distinct governed image taken through upload, independent review and publication. */
export async function publishImage({ payload, base, token, actors, siteId, title, color }: {
  payload: Payload; base: string; token: string
  actors: { editor: TypedUser; reviewer: TypedUser; publisher: TypedUser }
  siteId: string; title: string; color: { r: number; g: number; b: number }
}) {
  const bytes = await sharp({ create: { width: 64, height: 48, channels: 3, background: color } }).png().toBuffer()
  const data = new FormData()
  for (const [key, value] of Object.entries({ siteId, title, alt: title + ' alt', rightsHolder: 'Fixture', license: 'Test only', rightsEvidence: 'Generated fixture' })) data.set(key, value)
  data.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'fixture.png')
  // Earlier negative tests exhaust the upload window of this disposable actor.
  await payload.db.pool.query("UPDATE media_upload_windows SET opened_at=now()-interval '2 minutes' WHERE actor_id=$1", [actors.editor.id])
  const response = await fetch(base + '/api/editorial/media/upload', { method: 'POST', headers: { authorization: 'JWT ' + token }, body: data })
  assert.equal(response.status, 201, await response.clone().text())
  const { id, revision } = await response.json() as { id: number; revision: string }
  const command = async (user: TypedUser, action: string, reason?: string) =>
    transitionMedia(await createLocalReq({ user }, payload), id, revision, action, reason)
  await command(actors.editor, 'submit')
  await command(actors.reviewer, 'approve')
  await command(actors.publisher, 'publish')
  return { id, revision, withdraw: () => command(actors.publisher, 'withdraw', 'Fixture license ended') }
}
