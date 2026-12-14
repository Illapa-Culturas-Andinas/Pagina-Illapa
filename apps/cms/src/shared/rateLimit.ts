/**
 * Límite de peticiones por origen para los endpoints públicos: una ventana fija por minuto,
 * en memoria. Es la segunda barrera; la primera es el proxy que publica el servicio.
 */
type Window = { start: number; count: number }

const windowMs = 60_000
const windows = new Map<string, Window>()

export const publicRateLimit = () => Math.max(1, Number(process.env.PUBLIC_RATE_LIMIT ?? 600) || 600)

/** `true` si la petición cabe en la ventana actual de su origen. */
export function withinLimit(key: string, limit = publicRateLimit(), now = Date.now()): boolean {
  const current = windows.get(key)
  if (!current || now - current.start >= windowMs) {
    // Limpieza ocasional para que el mapa no crezca con orígenes que ya no vuelven.
    if (windows.size > 5000)
      for (const [other, value] of windows) if (now - value.start >= windowMs) windows.delete(other)
    windows.set(key, { start: now, count: 1 })
    return true
  }
  current.count += 1
  return current.count <= limit
}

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
