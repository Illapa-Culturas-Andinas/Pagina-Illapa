/**
 * IndexNow: avisa a los buscadores que lo admiten (Bing y los que beben de su índice, entre
 * ellos varios asistentes de IA) de que una dirección se publicó o cambió, para que la
 * rastreen sin esperar. Google no lo usa. Solo actúa si hay clave (INDEXNOW_KEY) y el sitio
 * se sirve por https; la web publica la clave en /indexnow.txt para demostrar la propiedad.
 */
const endpoint = 'https://api.indexnow.org/indexnow'

export const indexNowKey = () => {
  const key = process.env.INDEXNOW_KEY?.trim() ?? ''
  return /^[a-zA-Z0-9-]{8,128}$/.test(key) ? key : null
}

/** Cuerpo del aviso para unas direcciones de un mismo sitio; `null` si no procede avisar. */
export function indexNowPayload(siteUrl: string, urls: string[], key = indexNowKey()) {
  let origin: URL
  try {
    origin = new URL(siteUrl)
  } catch {
    return null
  }
  const own = [...new Set(urls)].filter(url => url.startsWith(origin.origin + '/'))
  if (!key || origin.protocol !== 'https:' || !own.length) return null
  return { host: origin.host, key, keyLocation: `${origin.origin}/indexnow.txt`, urlList: own.slice(0, 10_000) }
}

export function notifyIndexNow(siteUrl: string, urls: string[]): void {
  const payload = indexNowPayload(siteUrl, urls)
  if (!payload) return
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    /* es un aviso de cortesía: si falla, el buscador lo encontrará por el sitemap */
  })
}
