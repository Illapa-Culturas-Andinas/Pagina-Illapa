import { unobserved, type Observe } from './telemetry.js'

/** Por qué falló una llamada a un servicio externo. `status` lleva su código cuando respondió. */
export class UpstreamError extends Error {
  constructor(
    readonly reason: 'timeout' | 'network' | 'status' | 'open' | 'body',
    readonly status?: number,
    /** Con un 429: cuánto pide esperar el servicio. */
    readonly retryAfterMs?: number,
  ) {
    super(`upstream ${reason}${status ? ` ${status}` : ''}`)
  }
}

export interface UpstreamOptions {
  request?: typeof fetch
  /** Nombre del servicio en métricas y trazas, y cómo observarlo. */
  target?: string
  observe?: Observe
  /** Espera máxima de cada intento. */
  timeoutMs?: number
  /** Intentos por llamada ante fallos de red, esperas agotadas o errores 5xx. */
  attempts?: number
  /** Pausa antes del segundo intento; se dobla en cada uno y lleva una parte al azar. */
  pauseMs?: number
  /** Llamadas fallidas seguidas que abren el cortacircuitos. */
  failures?: number
  /** Tiempo que el cortacircuitos queda abierto. */
  coolMs?: number
  now?: () => number
}

/**
 * Llamadas de lectura a un servicio externo que puede fallar: tiempo límite, reintentos con
 * espera creciente y cortacircuitos. Tras varios fallos seguidos deja de llamar un rato y
 * responde al momento; pasado ese rato deja pasar una sola llamada de prueba.
 *
 * Un 429 no se reintenta y abre el cortacircuitos el tiempo que pida `Retry-After`. Los demás
 * 4xx son respuestas válidas de un servicio sano: ni se reintentan ni cuentan como fallo.
 */
export class Upstream {
  private readonly request: typeof fetch
  private readonly timeoutMs: number
  private readonly attempts: number
  private readonly pauseMs: number
  private readonly failures: number
  private readonly coolMs: number
  private readonly now: () => number
  private readonly target: string
  private readonly observe: Observe
  private failed = 0
  private openUntil = 0
  private probing = false

  constructor(options: UpstreamOptions = {}) {
    this.request = options.request ?? fetch
    this.timeoutMs = options.timeoutMs ?? 5000
    this.attempts = options.attempts ?? 3
    this.pauseMs = options.pauseMs ?? 300
    this.failures = options.failures ?? 5
    this.coolMs = options.coolMs ?? 60_000
    this.now = options.now ?? Date.now
    this.target = options.target ?? 'upstream'
    this.observe = options.observe ?? unobserved
  }

  /** Con `body` la petición es un POST con ese JSON: solo para lecturas (GraphQL), porque se reintenta. */
  json(url: string, headers: Record<string, string>, body?: unknown): Promise<unknown> {
    return this.observe(this.target, () => this.guarded(url, headers, body))
  }

  private async guarded(url: string, headers: Record<string, string>, body?: unknown): Promise<unknown> {
    if (this.failed >= this.failures) {
      if (this.now() < this.openUntil || this.probing) throw new UpstreamError('open')
      this.probing = true
    }
    try {
      const reply = await this.attempt(url, headers, body)
      this.failed = 0
      return reply
    } catch (error) {
      const fault = error instanceof UpstreamError ? error : new UpstreamError('network')
      if (fault.status === 429) {
        this.failed = this.failures
        this.openUntil = this.now() + (fault.retryAfterMs ?? this.coolMs)
      } else if (fault.reason === 'status' && fault.status! < 500) this.failed = 0
      else if (++this.failed >= this.failures) this.openUntil = this.now() + this.coolMs
      throw fault
    } finally {
      this.probing = false
    }
  }

  private async attempt(url: string, headers: Record<string, string>, body?: unknown): Promise<unknown> {
    let fault = new UpstreamError('network')
    for (let attempt = 1; attempt <= this.attempts; attempt++) {
      try {
        const response = await this.request(url, {
          ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
          headers: {
            Accept: 'application/json',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...headers,
          },
          signal: AbortSignal.timeout(this.timeoutMs),
          redirect: 'error',
        })
        if (response.ok)
          return await response.json().catch(() => {
            throw new UpstreamError('body')
          })
        const seconds = Number(response.headers.get('retry-after'))
        fault = new UpstreamError(
          'status',
          response.status,
          response.status === 429 && seconds > 0 ? Math.min(seconds, 3600) * 1000 : undefined,
        )
      } catch (error) {
        if (error instanceof UpstreamError) throw error
        fault = new UpstreamError(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network')
      }
      if (fault.reason === 'status' && fault.status! < 500) throw fault
      if (attempt < this.attempts)
        await new Promise(resolve => setTimeout(resolve, this.pauseMs * 2 ** (attempt - 1) * (0.5 + Math.random() / 2)))
    }
    throw fault
  }
}
