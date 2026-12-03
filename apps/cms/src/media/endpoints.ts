import { APIError, type Endpoint, type PayloadRequest } from 'payload'
import { preauthenticate } from '../editorial/authority'
import { assertSameOrigin } from '../editorial/workspace'
import { maxBytes } from './storage'
import { transitionMedia, uploadMedia } from './commands'

async function boundedForm(req: PayloadRequest) {
  const reader = req.body?.getReader()
  const limit = maxBytes + 64 * 1024
  if (!reader) throw new APIError('Archivo requerido', 400)
  let size = 0
  const chunks: Uint8Array<ArrayBuffer>[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) { await reader.cancel(); throw new APIError('Archivo demasiado grande', 413) }
    chunks.push(new Uint8Array(value))
  }
  try { return await new Response(new Blob(chunks), { headers: { 'content-type': req.headers.get('content-type') || '' } }).formData() }
  catch { throw new APIError('Formulario inválido', 400) }
}

export const mediaEndpoints: Endpoint[] = [
  { path: '/editorial/media/upload', method: 'post', handler: async req => {
    assertSameOrigin(req)
    await preauthenticate(req)
    return Response.json(await uploadMedia(req, await boundedForm(req)), { status: 201 })
  } },
  { path: '/editorial/media/transition', method: 'post', handler: async req => {
    assertSameOrigin(req)
    await preauthenticate(req)
    const input = await req.json?.()
    if (!input || Object.keys(input).some(k => !['id', 'revision', 'action', 'reason'].includes(k))) throw new APIError('Comando inválido', 400)
    return Response.json(await transitionMedia(req, input.id, input.revision, input.action, input.reason))
  } },
]
