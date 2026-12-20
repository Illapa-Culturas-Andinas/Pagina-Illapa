import { csv, withoutTrailingSlash } from '@platform/kernel/env'

/**
 * Avisa a cada despliegue de la web de que el contenido público cambió, para que descarte su
 * caché. No bloquea a quien guarda: se hace en segundo plano y, si una web tarda o no responde,
 * se reintenta unas veces; si aun así falla, esa web verá el cambio al caducar su caché.
 */
const attempts = 3
const timeoutMs = 10_000
const pauseMs = 1500

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function notify(url: string, secret: string): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(`${url}/api/revalidate/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.ok) return
    } catch {
      /* la web no respondió a tiempo: se reintenta */
    }
    if (attempt < attempts) await pause(pauseMs)
  }
  console.warn(`[web] ${url} no confirmó el aviso de contenido nuevo; lo verá al caducar su caché.`)
}

let pending = false

export function refreshWebs() {
  const secret = process.env.REVALIDATE_SECRET
  const urls = csv(process.env.WEB_REVALIDATE_URLS).map(withoutTrailingSlash)
  // Muchos cambios seguidos (una carga en bloque) producen un solo aviso.
  if (!secret || !urls.length || pending) return
  pending = true
  // Tras un instante: el hook corre antes de que la transacción del cambio quede confirmada.
  setTimeout(() => {
    pending = false
    for (const url of urls) void notify(url, secret)
  }, 400).unref()
}
