import { createHmac } from 'node:crypto'
import { FixedWindowLimiter, SharedLimiter } from '@platform/kernel/rate-limit'
import { APIError, type CollectionBeforeOperationHook } from 'payload'
import { errors } from './errors.ts'
import { say } from './i18n.ts'

/**
 * Límite de peticiones por origen para los endpoints públicos: una ventana fija por minuto,
 * en memoria. Es la segunda barrera; la primera es el proxy que publica el servicio.
 */
export const publicRateLimit = () => Math.max(1, Number(process.env.PUBLIC_RATE_LIMIT ?? 600) || 600)

const limiter = new FixedWindowLimiter({ limit: publicRateLimit(), capacity: 50_000 })

/** `true` si la petición cabe en la ventana actual de su origen. */
export const withinLimit = (key: string, limit = publicRateLimit(), now = Date.now()): boolean =>
  limiter.allow(key, now, limit)

/** Proxies de confianza delante del CMS (variable TRUSTED_PROXY_HOPS). Cada uno añade una IP al final de `X-Forwarded-For`. */
export const trustedProxyHops = () => Math.max(0, Math.trunc(Number(process.env.TRUSTED_PROXY_HOPS ?? 1)) || 0)

/**
 * Origen de una petición. `X-Forwarded-For` es una lista que cada salto alarga por la derecha;
 * lo que hay a la izquierda lo puede escribir el propio cliente. Por eso se toma la IP que
 * añadió el último salto de confianza, contando desde el final, y nunca la primera.
 */
export function clientKey(headers: Headers | undefined, hops = trustedProxyHops()): string {
  const chain = (headers?.get('x-forwarded-for') ?? '')
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
  return chain[chain.length - Math.max(1, hops)] ?? 'direct'
}

const minute = 60_000
/** Intentos por visitante y ventana de cada operación de acceso. El bloqueo por cuenta (5 fallos) es aparte. */
export const attemptRules: Partial<Record<string, { limit: number; windowMs: number }>> = {
  login: { limit: Math.max(1, Number(process.env.LOGIN_RATE_LIMIT ?? 20) || 20), windowMs: 10 * minute },
  // Cada petición envía un correo: sin tope, sirve para inundar un buzón ajeno.
  forgotPassword: { limit: 5, windowMs: 60 * minute },
  resetPassword: { limit: 10, windowMs: 60 * minute },
}

const attemptLimiters = new Map<string, SharedLimiter>()

/**
 * Límite de intentos de acceso por visitante, compartido entre réplicas (tabla `rate_limit_windows`).
 * La clave es una huella de la IP con el secreto del CMS: la dirección no se guarda.
 */
export const limitAttempts: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  const rule = attemptRules[operation]
  // Solo lo que llega por HTTP: el propio servidor (siembra, tareas) no tiene visitante.
  if (!rule || req.payloadAPI === 'local') return args
  let limiter = attemptLimiters.get(operation)
  if (!limiter) {
    const { pool } = req.payload.db
    limiter = new SharedLimiter({
      ...rule,
      table: 'rate_limit_windows',
      query: (text, values) => pool.query(text, values),
      failed: () => req.payload.logger.warn('[rate-limit] la base no respondió; decide el límite del proceso'),
    })
    attemptLimiters.set(operation, limiter)
    // Las ventanas vencidas se borran cada minuto: la tabla no crece.
    if (attemptLimiters.size === 1) setInterval(() => void limiter!.purge().catch(() => {}), minute).unref()
  }
  const visitor = createHmac('sha256', req.payload.secret).update(clientKey(req.headers)).digest('hex')
  if (!(await limiter.allow(`${operation}:${visitor}`))) throw new APIError(say(req, errors.tooManyAttempts), 429)
  return args
}
