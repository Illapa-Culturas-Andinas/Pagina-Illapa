import { platformApi } from '@platform/contracts/client'
import { withoutTrailingSlash } from '@platform/kernel/env'
import { signBody, webhookAudience } from '@platform/kernel/token'

/**
 * Avisos del CMS a la API de la plataforma. El CMS solo cuenta qué pasó («el contenido público
 * cambió», con las direcciones recién publicadas); descartar la caché de las webs y avisar a
 * los buscadores es trabajo de la API. No bloquea a quien guarda: se envía en segundo plano,
 * firmado, y se reintenta unas veces; si aun así falla, las webs verán el cambio al caducar su caché.
 */
type ContentChanged = { event: 'content.changed'; published: { siteUrl: string; urls: string[] }[] }

const attempts = 3
const timeoutMs = 10_000
const pauseMs = 1500
/** Límites del contrato (webhooks-v1.openapi.json): sitios por aviso y direcciones por sitio. */
const maxSites = 20
const maxUrls = 100

/** Reparte lo publicado en avisos que caben en el contrato. Sin nada publicado, un aviso vacío. */
export function contentEvents(published: Map<string, Set<string>>): ContentChanged[] {
  const sites = [...published].flatMap(([siteUrl, urls]) => {
    const all = [...urls]
    return Array.from({ length: Math.ceil(all.length / maxUrls) }, (_, part) => ({
      siteUrl,
      urls: all.slice(part * maxUrls, (part + 1) * maxUrls),
    }))
  })
  return Array.from({ length: Math.max(1, Math.ceil(sites.length / maxSites)) }, (_, part) => ({
    event: 'content.changed' as const,
    published: sites.slice(part * maxSites, (part + 1) * maxSites),
  }))
}

async function send(base: string, secret: string, event: ContentChanged): Promise<void> {
  const body = JSON.stringify(event)
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const { response } = await platformApi(base).POST('/v1/webhooks/content', {
        // La firma dura un minuto y va ligada a este cuerpo exacto: se firma en cada intento.
        params: { header: { 'X-Platform-Signature': signBody(body, secret, webhookAudience, 'cms') } },
        body: event,
        bodySerializer: () => body,
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.status === 202) return
    } catch {
      /* la API no respondió a tiempo: se reintenta */
    }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, pauseMs))
  }
  console.warn('[api] La API no confirmó el aviso de contenido nuevo; las webs lo verán al caducar su caché.')
}

let pending: Map<string, Set<string>> | null = null

/**
 * El contenido público cambió. `published` es una dirección recién publicada, para los buscadores.
 * Muchos cambios seguidos (una carga en bloque) salen en un solo aviso.
 */
export function contentChanged(published?: { siteUrl: string; url: string }) {
  const base = withoutTrailingSlash(process.env.PLATFORM_API_URL ?? '')
  const secret = process.env.PLATFORM_TOKEN_SECRET ?? ''
  if (!base || secret.length < 32) return
  if (!pending) {
    pending = new Map()
    // Tras un instante: el hook corre antes de que la transacción del cambio quede confirmada.
    setTimeout(() => {
      const batch = pending!
      pending = null
      for (const event of contentEvents(batch)) void send(base, secret, event)
    }, 400).unref()
  }
  if (published) pending.set(published.siteUrl, (pending.get(published.siteUrl) ?? new Set()).add(published.url))
}
