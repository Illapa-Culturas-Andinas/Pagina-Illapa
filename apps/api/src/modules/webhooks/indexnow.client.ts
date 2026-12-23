/**
 * IndexNow: avisa a los buscadores que lo admiten (Bing y los que beben de su índice, entre
 * ellos varios asistentes de IA) de que una dirección se publicó o cambió, para que la
 * rastreen sin esperar. Google no lo usa. Solo actúa si hay clave (INDEXNOW_KEY) y el sitio
 * se sirve por https; la web publica la clave en /indexnow.txt para demostrar la propiedad.
 */
const endpoint = 'https://api.indexnow.org/indexnow'

/** Cuerpo del aviso para unas direcciones de un mismo sitio; `null` si no procede avisar. */
export function indexNowPayload(siteUrl: string, urls: string[], key: string | null) {
  let origin: URL
  try {
    origin = new URL(siteUrl)
  } catch {
    return null
  }
  // Un sitio puede ocupar una carpeta del dominio (https://acme.example/es): su clave vale para ella.
  const base = origin.origin + origin.pathname.replace(/\/+$/, '')
  const own = [...new Set(urls)].filter(url => url.startsWith(base + '/'))
  if (!key || origin.protocol !== 'https:' || !own.length) return null
  return { host: origin.host, key, keyLocation: `${base}/indexnow.txt`, urlList: own.slice(0, 10_000) }
}

/** Envía el aviso. Es de cortesía: si falla, el buscador encontrará la página por el sitemap. */
export async function notifyIndexNow(payload: NonNullable<ReturnType<typeof indexNowPayload>>, request = fetch) {
  await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {})
}
