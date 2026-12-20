import { unobserved, type Observe } from '../../core/telemetry.js'

/** Respuesta del servicio del asistente: su estado y su cuerpo JSON (o `null` si no lo es). */
export interface AssistantReply {
  status: number
  body: unknown
}

/** El asistente tardó más de lo que se le espera. */
export class AssistantTimeout extends Error {}

/**
 * Cliente del servicio del asistente (illapa-agent). Cada llamada lleva el permiso de minutos de
 * quien la hace: el asistente lo presenta al CMS y actúa solo con lo que esa persona puede ver y editar.
 */
export class AssistantClient {
  constructor(
    private readonly baseUrl: string,
    private readonly request: typeof fetch = fetch,
    private readonly observe: Observe = unobserved,
  ) {}

  async call(
    path: string,
    delegation: string,
    init: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs: number },
  ): Promise<AssistantReply> {
    try {
      const response = await this.observe(
        'assistant',
        trace =>
          this.request(`${this.baseUrl}${path}`, {
            method: init.method ?? 'GET',
            headers: {
              Authorization: `JWT ${delegation}`,
              Accept: 'application/json',
              ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
              ...trace,
            },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
            signal: AbortSignal.timeout(init.timeoutMs),
          }),
        { propagate: true },
      )
      return { status: response.status, body: await response.json().catch(() => null) }
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') throw new AssistantTimeout()
      throw error
    }
  }
}
