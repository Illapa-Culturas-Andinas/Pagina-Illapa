import { isIP } from 'node:net'
import { csv, withoutTrailingSlash } from '@platform/kernel/env'

/** A single address or a CIDR range; `/0` would trust every peer. */
function isProxy(value: string) {
  const [address, prefix, ...rest] = value.split('/')
  const family = isIP(address)
  if (!family || rest.length) return false
  if (prefix === undefined) return true
  return /^[1-9]\d{0,2}$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)
}

/** Same server and database name, whatever the credentials or options. */
function sameDatabase(first: string, second: string) {
  const identity = (value: string) => {
    const url = new URL(value)
    return `${url.hostname.toLowerCase()}:${url.port || '5432'}${url.pathname}`
  }
  try {
    return identity(first) === identity(second)
  } catch {
    return first === second
  }
}

export interface ApiConfig {
  enabled: boolean
  sites: string[]
  origins: string[]
  databaseUrl?: string
  hashSecret?: string
  trustedProxies: string[]
  rateLimit: number
  retentionDays?: number
  /** Secreto con el que el CMS firma los tokens del panel. Sin él, las rutas del panel están cerradas. */
  tokenSecret?: string
  /** Orígenes del panel (la dirección pública del CMS) desde los que su navegador llama a la API. */
  panelOrigins: string[]
  /** Despliegues de la web (por la red interna) a los que pedir que descarten su caché. */
  webUrls: string[]
  /** Secreto que comparten la API y las webs para ese aviso. */
  revalidateSecret?: string
  /** Clave de IndexNow; sin ella no se avisa a los buscadores. */
  indexNowKey?: string
  /** Servicio del asistente de contenidos (illapa-agent), por la red interna. Sin él, desactivado. */
  assistantUrl?: string
  reviews: ReviewsConfig
}

/** Reseñas de terceros. Una fuente sin clave o sin lugares permitidos está desactivada. */
export interface ReviewsConfig {
  google?: { key: string; places: string[]; url?: string }
  /** `cacheSeconds` solo debe ser mayor que cero si el contrato con Tripadvisor lo autoriza. */
  tripadvisor?: { key: string; places: string[]; url?: string; cacheSeconds: number }
  /** Consultas a cada fuente en 24 horas; al llegar al tope se responde 429 hasta que pasen. */
  dailyLimit: number
}

export function readConfig(env = process.env): ApiConfig {
  const list = (key: string) => csv(env[key])
  const positive = (value: string | undefined, fallback?: number) => {
    if (value === undefined) return fallback
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < 1 || n > 36500) throw new Error('Invalid inquiry configuration')
    return n
  }
  // `url` cambia la dirección de la fuente; solo para probar contra un servicio simulado.
  const source = (key: string | undefined, places: string[], url: string | undefined) => {
    if (!places.every(place => /^[A-Za-z0-9_-]{1,255}$/.test(place))) throw new Error('Invalid inquiry configuration')
    if (!key?.trim() || !places.length) return undefined
    return { key: key.trim(), places, url: withoutTrailingSlash(url ?? '') || undefined }
  }
  const tripadvisor = source(
    env.TRIPADVISOR_API_KEY,
    list('REVIEWS_TRIPADVISOR_LOCATION_IDS'),
    env.REVIEWS_TRIPADVISOR_URL,
  )
  const config: ApiConfig = {
    enabled: env.INQUIRY_CAPTURE_ENABLED === 'true',
    sites: list('INQUIRY_SITE_IDS'),
    origins: list('INQUIRY_ORIGINS'),
    databaseUrl: env.INQUIRY_DATABASE_URL,
    hashSecret: env.INQUIRY_HASH_SECRET,
    trustedProxies: list('INQUIRY_TRUSTED_PROXIES'),
    rateLimit: positive(env.INQUIRY_RATE_LIMIT, 10)!,
    retentionDays: positive(env.INQUIRY_RETENTION_DAYS),
    tokenSecret: (env.PLATFORM_TOKEN_SECRET?.length ?? 0) >= 32 ? env.PLATFORM_TOKEN_SECRET : undefined,
    panelOrigins: list('PANEL_ORIGINS'),
    webUrls: list('WEB_REVALIDATE_URLS').map(withoutTrailingSlash),
    revalidateSecret: (env.REVALIDATE_SECRET?.length ?? 0) >= 32 ? env.REVALIDATE_SECRET : undefined,
    assistantUrl: withoutTrailingSlash(env.ASSISTANT_URL ?? '') || undefined,
    reviews: {
      google: source(env.GOOGLE_PLACES_API_KEY, list('REVIEWS_GOOGLE_PLACE_IDS'), env.REVIEWS_GOOGLE_URL),
      tripadvisor: tripadvisor && {
        ...tripadvisor,
        cacheSeconds: env.REVIEWS_TRIPADVISOR_CACHE_SECONDS ? positive(env.REVIEWS_TRIPADVISOR_CACHE_SECONDS)! : 0,
      },
      dailyLimit: positive(env.REVIEWS_DAILY_LIMIT, 200)!,
    },
    // La forma que exige el protocolo: 8 a 128 letras, números o guiones.
    indexNowKey: /^[a-zA-Z0-9-]{8,128}$/.test(env.INDEXNOW_KEY?.trim() ?? '') ? env.INDEXNOW_KEY!.trim() : undefined,
  }
  const upstreams = [config.assistantUrl, config.reviews.google?.url, config.reviews.tripadvisor?.url]
  for (const url of [...config.webUrls, ...upstreams.filter(url => url !== undefined)])
    if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error('Invalid inquiry configuration')
  for (const origin of [...config.origins, ...config.panelOrigins]) {
    const url = new URL(origin)
    if (!['https:', 'http:'].includes(url.protocol) || url.origin !== origin)
      throw new Error('Invalid inquiry configuration')
  }
  if (!config.trustedProxies.every(isProxy)) throw new Error('Invalid inquiry configuration')
  if (config.databaseUrl && env.DATABASE_URL && sameDatabase(config.databaseUrl, env.DATABASE_URL))
    throw new Error('Invalid inquiry configuration')
  if (config.enabled && (!config.databaseUrl || (config.hashSecret?.length ?? 0) < 32))
    throw new Error('Invalid inquiry configuration')
  return config
}
