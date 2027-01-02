import type { SharedLimiter } from '@platform/kernel/rate-limit'
import { ApiFault } from '../../core/fault.js'
import { AssistantTimeout, type AssistantClient } from './assistant.client.js'
import type { Action, Caller, Message, SeoRequest, SuggestionRequest } from './assistant.contract.js'
import type { AssistantAuditRepository } from './assistant.repository.js'

export const ASSISTANT_CLIENT = Symbol('ASSISTANT_CLIENT')
export const ASSISTANT_AUDIT = Symbol('ASSISTANT_AUDIT')

const quickMs = 15_000
/** Una respuesta del modelo puede tardar: se espera hasta 5 minutos. */
const replyMs = 300_000
/** Una sugerencia que tarda más ya no sirve: la persona siguió escribiendo. */
const suggestionMs = 35_000
/** El SEO de una página entera se pide con un botón y se espera: el asistente se da 90 segundos. */
const seoMs = 100_000
/** Códigos del asistente que el panel sabe explicar; el resto sale como fallo del asistente. */
const passed: Record<number, string> = { 401: 'forbidden', 403: 'forbidden', 404: 'not_found', 409: 'busy' }
/** Por qué falló el proveedor del modelo, según el asistente: el panel lo explica a quien pregunta. */
const providerFaults: Record<string, string> = {
  model_credit: 'assistant_credit',
  model_key: 'assistant_key',
  model_busy: 'assistant_overloaded',
}
const providerFault = (body: unknown) => providerFaults[String((body as { detail?: unknown } | null)?.detail)]

type Audit = Pick<AssistantAuditRepository, 'begin' | 'end'>

/**
 * Conversaciones con el asistente de contenidos. Cada petición se anota antes de salir (sin
 * constancia no hay llamada) y se cierra con su resultado.
 */
export class AssistantService {
  constructor(
    private readonly client: AssistantClient | null,
    private readonly audit: Audit | null,
    /** Mensajes por persona y hora: cada uno es una llamada al modelo, que se paga. */
    private readonly limiter?: Pick<SharedLimiter, 'allow'>,
    /** Sugerencias por persona y hora, aparte: son cortas y se piden mucho más. */
    private readonly suggestionLimiter?: Pick<SharedLimiter, 'allow'>,
  ) {}

  /** Disponible solo con el servicio configurado y con base de datos donde dejar constancia. */
  get enabled(): boolean {
    return Boolean(this.client && this.audit)
  }

  list(who: Caller) {
    return this.run(who, 'list', '/v1/conversations', { timeoutMs: quickMs })
  }

  create(who: Caller) {
    return this.run(who, 'create', '/v1/conversations', { method: 'POST', timeoutMs: quickMs })
  }

  read(who: Caller, id: string) {
    return this.run(who, 'read', `/v1/conversations/${id}/messages`, { timeoutMs: quickMs }, id)
  }

  async send(who: Caller, id: string, message: Message) {
    if (this.limiter && !(await this.limiter.allow(`assistant:${who.userId}`))) throw new ApiFault('rate_limited', 429)
    const body = { text: message.text.trim(), pageId: message.pageId }
    const init = { method: 'POST' as const, body, timeoutMs: replyMs }
    return this.run(who, 'message', `/v1/conversations/${id}/messages`, init, id, message.pageId)
  }

  suggest(who: Caller, request: SuggestionRequest) {
    return this.propose(who, '/v1/suggestions', request, suggestionMs)
  }

  seo(who: Caller, request: SeoRequest) {
    return this.propose(who, '/v1/seo', request, seoMs)
  }

  /** Propuestas que no guardan nada: comparten tope y constancia (`suggest`). */
  private async propose(
    who: Caller,
    path: string,
    { pageId, ...body }: SuggestionRequest | SeoRequest,
    timeoutMs: number,
  ) {
    if (this.suggestionLimiter && !(await this.suggestionLimiter.allow(`assistant-suggest:${who.userId}`)))
      throw new ApiFault('rate_limited', 429)
    const init = { method: 'POST' as const, body, timeoutMs }
    return this.run(who, 'suggest', path, init, undefined, pageId)
  }

  private async run(
    who: Caller,
    action: Action,
    path: string,
    init: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs: number },
    conversationId?: string,
    pageId?: number,
  ): Promise<unknown> {
    const { client, audit } = this
    if (!client || !audit) throw new ApiFault('assistant_off', 503)
    const entry = await audit.begin(who, action, conversationId, pageId).catch(() => {
      throw new ApiFault('temporarily_unavailable', 503)
    })
    const started = Date.now()
    let status = 502
    let saved: boolean | undefined
    try {
      const reply = await client.call(path, who.delegation, init)
      const ok = reply.status >= 200 && reply.status < 300 && reply.body !== null && typeof reply.body === 'object'
      if (!ok)
        throw new ApiFault(
          passed[reply.status] ?? providerFault(reply.body) ?? 'assistant_failed',
          passed[reply.status] ? reply.status : 502,
        )
      status = reply.status
      if (action === 'message') saved = (reply.body as { saved?: unknown }).saved === true
      return reply.body
    } catch (error) {
      const fault =
        error instanceof ApiFault
          ? error
          : error instanceof AssistantTimeout
            ? new ApiFault('timeout', 504)
            : new ApiFault('assistant_failed', 502)
      // El panel recibe 403 tanto si el asistente dice 401 como 403: en ambos casos el permiso ya no vale.
      status = fault.code === 'forbidden' ? 403 : fault.getStatus()
      throw status === fault.getStatus() ? fault : new ApiFault(fault.code, status)
    } finally {
      // Si no se puede cerrar la anotación queda como «en curso»: la petición ya consta.
      await audit.end(entry, status, Date.now() - started, saved).catch(() => {})
    }
  }
}
