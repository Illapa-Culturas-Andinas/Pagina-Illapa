import type { Payload } from 'payload'

/** Direcciones distintas por sitio: un robot que las inventa no hace crecer la tabla sin fin. */
const maxPerSite = 1000
const cleanEveryMs = 60 * 60 * 1000

/** Lo que piden los robots que buscan fallos de seguridad, y los archivos: nadie lo va a redirigir. */
const noise = /\/(\.|wp-|xmlrpc|cgi-bin|vendor\/|phpmyadmin|admin(\/|$))|\.(?!html?\/?$|pdf\/?$)[a-z0-9]{2,5}\/?$/i

/** Si merece la pena anotar una dirección que no existe. */
export const worthNoting = (path: string | null): path is string =>
  path !== null && path.length <= 300 && !noise.test(path)

let cleanedAt = 0

/** Anota una dirección que no existe, o suma una vez más. Nunca retrasa ni estropea la respuesta a la web. */
export async function recordMissing(payload: Payload, site: number, path: string | null, now = Date.now()) {
  if (!worthNoting(path)) return
  const { pool } = payload.db
  try {
    await pool.query(
      `INSERT INTO missing_paths (site_id, path, hits)
       SELECT $1::integer, $2::varchar, 1
       WHERE (SELECT count(*) FROM missing_paths WHERE site_id = $1) < ${maxPerSite}
          OR EXISTS (SELECT 1 FROM missing_paths WHERE site_id = $1 AND path = $2)
       ON CONFLICT (site_id, path) DO UPDATE SET hits = missing_paths.hits + 1, updated_at = now()`,
      [site, path],
    )
    if (now - cleanedAt < cleanEveryMs) return
    cleanedAt = now
    // Lo que se pidió una sola vez suele ser una errata; lo demás se olvida a los 90 días sin pedirse.
    await pool.query(
      `DELETE FROM missing_paths
       WHERE updated_at < now() - interval '90 days' OR (hits = 1 AND updated_at < now() - interval '14 days')`,
    )
  } catch (error) {
    payload.logger.warn(`[404] No se anotó una dirección: ${error instanceof Error ? error.message : 'error'}`)
  }
}
