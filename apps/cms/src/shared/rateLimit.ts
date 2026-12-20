import { FixedWindowLimiter } from '@platform/kernel/rate-limit'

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
