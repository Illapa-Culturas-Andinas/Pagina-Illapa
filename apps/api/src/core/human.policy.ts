import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from './config.js'
import { ApiFault } from './fault.js'
import { log } from './log.js'
import { unobserved, type Observe } from './telemetry.js'

/** Cabecera en la que la web envía la prueba. No va en el cuerpo: cambia en cada intento y el cuerpo no. */
export const humanHeader = 'turnstile-token'

/** Qué formulario se envía: la prueba de uno no sirve para otro. */
export type HumanAction = 'inquiry' | 'claim'

type Verdict = { success?: boolean; action?: string; hostname?: string; 'error-codes'?: string[] }

/**
 * Comprobación de que un envío público lo hace una persona (Cloudflare Turnstile). El navegador
 * obtiene una prueba de un solo uso y aquí se confirma con Cloudflare que es válida, de este
 * formulario y de la web que lo envía. A Cloudflare solo se le manda la prueba: ni la IP ni los datos.
 *
 * Sin clave está desactivada. Con ella, lo que no se puede comprobar no se registra.
 */
export class HumanCheck {
  constructor(
    private readonly config: ApiConfig['turnstile'],
    private readonly observe: Observe = unobserved,
    private readonly request: typeof fetch = fetch,
  ) {}

  async assert(request: Pick<FastifyRequest, 'headers'>, action: HumanAction): Promise<void> {
    if (!this.config) return
    const token = request.headers[humanHeader]
    if (typeof token !== 'string' || !token || token.length > 2048) throw new ApiFault('verification_failed', 403)
    let verdict: Verdict
    try {
      verdict = await this.observe('turnstile', () => this.verify(token))
    } catch {
      log().warn({}, 'turnstile unavailable')
      throw new ApiFault('temporarily_unavailable', 503)
    }
    const codes = verdict['error-codes'] ?? []
    // Una clave equivocada rechaza a todo el mundo: tiene que verse en el registro.
    if (codes.some(code => code.endsWith('-input-secret'))) log().error({ codes }, 'turnstile secret rejected')
    if (verdict.success !== true || verdict.action !== action || verdict.hostname !== hostOf(request.headers.origin))
      throw new ApiFault('verification_failed', 403)
  }

  private async verify(token: string): Promise<Verdict> {
    const response = await this.request(this.config!.url, {
      method: 'POST',
      body: new URLSearchParams({ secret: this.config!.secret, response: token }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    // Una prueba mal formada llega como 400 con su motivo en el cuerpo: es un rechazo, no una caída.
    if (!response.ok && response.status !== 400) throw new Error(`turnstile ${response.status}`)
    return (await response.json()) as Verdict
  }
}

/** Dominio de la web que envía; su origen ya pasó por la lista de permitidos. */
const hostOf = (origin: string | undefined) => (origin && URL.canParse(origin) ? new URL(origin).hostname : null)
