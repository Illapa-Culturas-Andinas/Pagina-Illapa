import { createPrivateKey } from 'node:crypto'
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

/** Mismo servidor y misma base, sean cuales sean las credenciales o las opciones. */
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
  /** Días que se conservan las consultas entregadas y la constancia del asistente; sin valor, no se borran. */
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
  /** Mensajes al asistente que cada persona puede enviar por hora. */
  assistantMessageLimit: number
  assistantSuggestionLimit: number
  /** Clave del CRM (32 caracteres o más), anterior a las del panel: solo lee los leads. */
  crmKey?: string
  /** Lectura del contenido publicado en el CMS. Sin ella, las rutas de contenido están apagadas. */
  content?: ContentConfig
  /** Documentación para desarrolladores en `/docs`. */
  docs: DocsConfig
  /** Acceso de lectura al OTM. Sin él, `/v1/otm` está apagado. */
  otm?: OtmConfig
  seo: SeoConfig
  reviews: ReviewsConfig
  /** Comprobación contra robots de los formularios públicos (Cloudflare Turnstile). Sin clave, desactivada. */
  turnstile?: { secret: string; url: string }
  telemetry: TelemetryConfig
}

export interface ContentConfig {
  /** Dirección del CMS en la red interna. */
  url: string
  /** Con ella el CMS sabe que quien lee es la plataforma y no le aplica el límite de los visitantes. */
  readerSecret?: string
  /** Dirección pública del CMS: completa la de las imágenes que sirve él. */
  publicUrl: string
}

export interface DocsConfig {
  /** Nombre de la organización, para el título. */
  brand?: string
  /** Dirección pública de la API, para los ejemplos. */
  apiUrl?: string
  /** Muestra también los contratos internos: los que usan la web y el panel. */
  internal: boolean
}

/** Registros, métricas y trazas. */
export interface TelemetryConfig {
  /** Nivel del registro. Sin él, una aplicación creada para pruebas no escribe; el arranque real usa `info`. */
  logLevel?: LogLevel
  /** Con él (32 caracteres o más) se sirve `GET /metrics` a quien lo presente; sin él, la ruta no existe. */
  metricsToken?: string
  /** Colector OTLP (HTTP) al que enviar las trazas. Sin él, no se generan. */
  tracesUrl?: string
  /** Parte de las peticiones que se traza cuando quien llama no lo decide (de 0 a 1). */
  sampleRatio: number
  serviceName: string
}

export const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const
export type LogLevel = (typeof logLevels)[number]

/** Cómo entra la API en el OTM: con un token fijo o con una cuenta propia de servicio. */
export interface OtmConfig {
  /** Dirección de su GraphQL. */
  url: string
  access: { token: string } | { username: string; password: string }
  /** Palabra que precede al token en `Authorization`. */
  scheme: string
}

/** Herramientas de SEO. Cada una se enciende con su acceso; sin él, el panel dice que falta. */
export interface SeoConfig {
  /** Cuenta de servicio de Google con lectura en Search Console y Analytics. */
  google?: { email: string; privateKey: string }
  /** Clave de la API de PageSpeed Insights. */
  pageSpeedKey?: string
  /** Token de Clarity de cada sitio, por su identificador. */
  clarity: Map<string, string>
}

/** Reseñas de terceros. Una fuente sin clave o sin lugares permitidos está desactivada. */
export interface ReviewsConfig {
  google?: { key: string; places: string[]; url?: string }
  /** `cacheSeconds` solo debe ser mayor que cero si el contrato con Tripadvisor lo autoriza. */
  tripadvisor?: { key: string; places: string[]; url?: string; cacheSeconds: number }
  /** Consultas a cada fuente en 24 horas; al llegar al tope se responde 429 hasta que pasen. */
  dailyLimit: number
}

/**
 * El archivo JSON de la cuenta de servicio de Google, tal cual o en base64 (en un `.env` cabe en una línea).
 * Uno a medias detiene el arranque: apagado sin avisar parecería que Google no responde.
 */
function serviceAccount(value: string | undefined): SeoConfig['google'] {
  const text = value?.trim()
  if (!text) return undefined
  try {
    const file = JSON.parse(text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8')) as {
      client_email?: unknown
      private_key?: unknown
    }
    if (typeof file.client_email !== 'string' || typeof file.private_key !== 'string') throw new Error()
    createPrivateKey(file.private_key)
    return { email: file.client_email, privateKey: file.private_key }
  } catch {
    // Sin el error original: podría llevar un trozo de la clave.
    throw new Error('Invalid GOOGLE_SERVICE_ACCOUNT')
  }
}

/** `sitio:token` separados por comas. */
function clarityTokens(pairs: string[]): Map<string, string> {
  return new Map(
    pairs.map(pair => {
      const [, site, token] = /^([a-z][a-z0-9-]{1,39}):(\S+)$/.exec(pair) ?? []
      if (!site || !token) throw new Error('Invalid CLARITY_API_TOKENS')
      return [site, token]
    }),
  )
}

export function readConfig(env = process.env): ApiConfig {
  const list = (key: string) => csv(env[key])
  const positive = (value: string | undefined, fallback?: number) => {
    // Vacía cuenta como ausente: así llega una variable sin valor desde Compose.
    if (value === undefined || value === '') return fallback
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
  const contentUrl = withoutTrailingSlash(env.CMS_BASE_URL ?? '')
  const otmUrl = withoutTrailingSlash(env.OTM_URL ?? '')
  const otmAccess = env.OTM_TOKEN?.trim()
    ? { token: env.OTM_TOKEN.trim() }
    : env.OTM_USERNAME && env.OTM_PASSWORD
      ? { username: env.OTM_USERNAME, password: env.OTM_PASSWORD }
      : undefined
  const ratio = env.OTEL_TRACES_SAMPLER_ARG === undefined ? 1 : Number(env.OTEL_TRACES_SAMPLER_ARG)
  if (!(ratio >= 0 && ratio <= 1)) throw new Error('Invalid inquiry configuration')
  if (env.LOG_LEVEL !== undefined && !logLevels.includes(env.LOG_LEVEL as LogLevel))
    throw new Error('Invalid inquiry configuration')
  const collector = withoutTrailingSlash(env.OTEL_EXPORTER_OTLP_ENDPOINT ?? '')
  const config: ApiConfig = {
    enabled: env.INQUIRY_CAPTURE_ENABLED === 'true',
    sites: list('INQUIRY_SITE_IDS'),
    // Las webs se dan con su dirección; si una ocupa una carpeta (https://acme.example/es), cuenta su origen.
    origins: [...new Set(list('INQUIRY_ORIGINS').map(url => new URL(url).origin))],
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
    assistantMessageLimit: positive(env.ASSISTANT_MESSAGE_LIMIT, 60)!,
    assistantSuggestionLimit: positive(env.ASSISTANT_SUGGESTION_LIMIT, 300)!,
    crmKey: (env.CRM_API_KEY?.length ?? 0) >= 32 ? env.CRM_API_KEY : undefined,
    content: contentUrl
      ? {
          url: contentUrl,
          readerSecret: env.CMS_READER_SECRET || undefined,
          publicUrl: withoutTrailingSlash(env.CMS_PUBLIC_URL || contentUrl),
        }
      : undefined,
    docs: {
      brand: env.CMS_BRAND_NAME?.trim() || undefined,
      apiUrl: withoutTrailingSlash(env.API_PUBLIC_URL ?? '') || undefined,
      internal: env.API_DOCS_INTERNAL === 'true',
    },
    otm: otmUrl && otmAccess ? { url: otmUrl, access: otmAccess, scheme: env.OTM_AUTH_SCHEME || 'JWT' } : undefined,
    seo: {
      google: serviceAccount(env.GOOGLE_SERVICE_ACCOUNT),
      pageSpeedKey: env.PAGESPEED_API_KEY?.trim() || undefined,
      clarity: clarityTokens(list('CLARITY_API_TOKENS')),
    },
    reviews: {
      google: source(env.GOOGLE_PLACES_API_KEY, list('REVIEWS_GOOGLE_PLACE_IDS'), env.REVIEWS_GOOGLE_URL),
      tripadvisor: tripadvisor && {
        ...tripadvisor,
        cacheSeconds: env.REVIEWS_TRIPADVISOR_CACHE_SECONDS ? positive(env.REVIEWS_TRIPADVISOR_CACHE_SECONDS)! : 0,
      },
      dailyLimit: positive(env.REVIEWS_DAILY_LIMIT, 200)!,
    },
    turnstile: env.TURNSTILE_SECRET_KEY?.trim()
      ? {
          secret: env.TURNSTILE_SECRET_KEY.trim(),
          url: env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        }
      : undefined,
    telemetry: {
      logLevel: env.LOG_LEVEL as LogLevel | undefined,
      metricsToken: (env.METRICS_TOKEN?.length ?? 0) >= 32 ? env.METRICS_TOKEN : undefined,
      tracesUrl: env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || (collector ? `${collector}/v1/traces` : undefined),
      sampleRatio: ratio,
      serviceName: env.OTEL_SERVICE_NAME || 'platform-api',
    },
    // La forma que exige el protocolo: 8 a 128 letras, números o guiones.
    indexNowKey: /^[a-zA-Z0-9-]{8,128}$/.test(env.INDEXNOW_KEY?.trim() ?? '') ? env.INDEXNOW_KEY!.trim() : undefined,
  }
  // Por la dirección del OTM viaja un acceso: sin cifrar, solo hacia la propia máquina (pruebas).
  if (config.otm) {
    const { protocol, hostname } = new URL(config.otm.url)
    if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname))
      throw new Error('Invalid inquiry configuration')
  }
  const upstreams = [
    config.assistantUrl,
    config.content?.url,
    config.content?.publicUrl,
    config.docs.apiUrl,
    config.otm?.url,
    config.reviews.google?.url,
    config.reviews.tripadvisor?.url,
    config.telemetry.tracesUrl,
    config.turnstile?.url,
  ]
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
