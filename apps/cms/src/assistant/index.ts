import type { Endpoint, PayloadRequest } from 'payload'
import { componentBlocks } from '../catalog/index.ts'
import { Pages } from '../collections/pages/index.ts'
import { describePages } from './schema.ts'
import { sessionToken } from './session.ts'

/**
 * Asistente de contenidos: un servicio aparte (illapa-agent) que corrige, mejora y completa
 * los textos de las páginas. El panel nunca habla con él directamente: estos endpoints le
 * reenvían las peticiones con la sesión de quien las hace, y el asistente actúa en el CMS
 * con esa misma sesión, así que solo ve y edita lo que esa persona puede ver y editar.
 *
 * Sin ASSISTANT_URL el asistente está desactivado.
 */
export const assistantUrl = () => process.env.ASSISTANT_URL?.replace(/\/+$/, '') || null

/** Una respuesta del modelo puede tardar: se espera hasta 5 minutos. */
const replyTimeout = 300_000
const maxMessageLength = 8000

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

function session(req: PayloadRequest): string | null {
  if (!req.user) return null
  return sessionToken(req.headers, req.payload.config.cookiePrefix)
}

async function forward(req: PayloadRequest, path: string, init: RequestInit = {}, timeout = 15_000) {
  const base = assistantUrl()
  if (!base) return json({ error: 'assistant_off' }, 503)
  const token = session(req)
  if (!token) return json({ error: 'unauthorized' }, 401)
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `JWT ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
    })
    const body = await response.json().catch(() => null)
    return json(body ?? { error: 'bad_gateway' }, body ? response.status : 502)
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    return json({ error: timedOut ? 'timeout' : 'unreachable' }, timedOut ? 504 : 502)
  }
}

const conversationId = (req: PayloadRequest) => {
  const id = String(req.routeParams?.id ?? '')
  return /^[0-9a-f-]{36}$/.test(id) ? id : null
}

const schema: Endpoint = {
  path: '/assistant/schema',
  method: 'get',
  handler: req => {
    if (!req.user) return json({ error: 'unauthorized' }, 401)
    return json(describePages(Pages.fields, componentBlocks))
  },
}

const status: Endpoint = {
  path: '/assistant/status',
  method: 'get',
  handler: req => (req.user ? json({ enabled: Boolean(assistantUrl()) }) : json({ error: 'unauthorized' }, 401)),
}

const list: Endpoint = {
  path: '/assistant/conversations',
  method: 'get',
  handler: req => forward(req, '/v1/conversations'),
}

const create: Endpoint = {
  path: '/assistant/conversations',
  method: 'post',
  handler: req => forward(req, '/v1/conversations', { method: 'POST' }),
}

const messages: Endpoint = {
  path: '/assistant/conversations/:id',
  method: 'get',
  handler: req => {
    const id = conversationId(req)
    return id ? forward(req, `/v1/conversations/${id}/messages`) : json({ error: 'not_found' }, 404)
  },
}

const send: Endpoint = {
  path: '/assistant/conversations/:id/messages',
  method: 'post',
  handler: async req => {
    const id = conversationId(req)
    if (!id) return json({ error: 'not_found' }, 404)
    const body = (await req.json?.().catch(() => null)) as { text?: unknown; pageId?: unknown } | null
    const text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (!text || text.length > maxMessageLength) return json({ error: 'invalid_message' }, 400)
    const pageId = Number.isInteger(body?.pageId) && (body?.pageId as number) > 0 ? body?.pageId : undefined
    return forward(
      req,
      `/v1/conversations/${id}/messages`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, pageId }) },
      replyTimeout,
    )
  },
}

export const assistantEndpoints: Endpoint[] = [schema, status, list, create, messages, send]
