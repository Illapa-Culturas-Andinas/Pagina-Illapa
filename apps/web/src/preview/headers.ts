/** HU-04 (RF-13) · Cabeceras de toda respuesta de `/preview`. Puro, sin Next.
 *
 * - Nunca se indexa ni se cachea.
 * - Solo el CMS puede enmarcarla (`frame-ancestors`): el origen sale de
 *   `CMS_BASE_URL` y, si el panel se abre desde otro origen (p. ej. `localhost`
 *   frente a `127.0.0.1`, o un dominio de administración distinto del que usa el
 *   servidor), de `CMS_ADMIN_ORIGINS` (separados por espacios o comas). Sin
 *   ningún origen válido, nadie puede enmarcarla.
 * - El token viaja en la URL de la primera petición: no sale en ningún `Referer`.
 */
function origins(raw: string | undefined): string[] {
  const found: string[] = []
  for (const value of (raw ?? '').split(/[\s,]+/).filter(Boolean)) {
    try {
      const url = new URL(value)
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !found.includes(url.origin)) found.push(url.origin)
    } catch { /* un valor mal escrito no abre nada */ }
  }
  return found
}

export function previewFrameAncestors(env: Record<string, string | undefined>): string {
  const allowed = [...new Set([...origins(env.CMS_BASE_URL), ...origins(env.CMS_ADMIN_ORIGINS)])]
  return `frame-ancestors ${allowed.length ? allowed.join(' ') : "'none'"}`
}

export function previewHeaders(env: Record<string, string | undefined>): Record<string, string> {
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'Content-Security-Policy': previewFrameAncestors(env),
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  }
}
