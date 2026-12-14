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

/** Origen de una petición: la IP que declara el proxy o, sin él, un origen común. */
export function clientKey(headers: Headers | undefined): string {
  const forwarded = headers?.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || headers?.get('x-real-ip') || 'direct'
}
