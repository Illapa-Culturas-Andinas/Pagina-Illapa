/** ADR-007 §2.6–2.7: global editorial component catalog, shared by every site.
 * Pure contract: no Payload, server or network imports. Each site owns its own
 * instances inside its pages; the catalog only defines shape, limits and versions.
 */

export const componentTypes = ['heading', 'rich-text', 'faq', 'image', 'video', 'gallery', 'list', 'links',
  'itinerary', 'table', 'cta', 'related-content', 'hero'] as const
export type ComponentType = typeof componentTypes[number]

/** Current schema version per component. Bumping one requires accepting older
 * instances (see `acceptsVersion`) or an explicit, tested transformation. */
export const componentSchemaVersions = {
  heading: 1, 'rich-text': 1, faq: 1, image: 1, video: 1, gallery: 1, list: 1, links: 1,
  itinerary: 1, table: 1, cta: 1, 'related-content': 1, hero: 1,
} as const satisfies Record<ComponentType, number>

export const componentLimits = {
  sectionsPerPage: 80, faqItems: 30, galleryItems: 24, listItems: 50, links: 30, itineraryStages: 60,
  tableColumns: 8, tableRows: 60, tableCellLength: 500, relatedItems: 12, shortText: 200, longText: 4000,
} as const

/** Spanish admin labels (adminLocale is fixed to Spanish, independent of the site). */
export const componentLabels: Record<ComponentType, string> = {
  heading: 'Encabezado', 'rich-text': 'Texto enriquecido', faq: 'Preguntas frecuentes', image: 'Imagen', video: 'Vídeo',
  gallery: 'Galería', list: 'Lista', links: 'Enlaces', itinerary: 'Itinerario', table: 'Tabla', cta: 'Llamada a la acción',
  'related-content': 'Contenido relacionado', hero: 'Portada',
}

export type PageReferenceV2 = { page: number }
export type GovernedImageV2 = { source: 'media'; media: number; alt: string }
export type ExternalImageV2 = { source: 'external'; url: string; alt: string; license: string; credit: string }
export type ImageV2 = GovernedImageV2 | ExternalImageV2
export type VideoProvider = 'youtube' | 'vimeo'

type Versioned<T extends ComponentType, Body> = { type: T; schemaVersion: number; id: string } & Body

/** Public DTO, discriminated by `type`. Rich text keeps the published Lexical tree. */
export type ComponentV2 =
  | Versioned<'heading', { level: 2 | 3 | 4 | 5 | 6; text: string }>
  | Versioned<'rich-text', { body: unknown }>
  | Versioned<'faq', { items: { question: string; answer: string }[] }>
  | Versioned<'image', { image: ImageV2; caption?: string }>
  | Versioned<'video', { provider: VideoProvider; videoId: string; title: string }>
  | Versioned<'gallery', { items: { image: ImageV2; caption?: string }[] }>
  | Versioned<'list', { style: 'bullet' | 'number'; items: string[] }>
  | Versioned<'links', { items: ({ kind: 'internal'; label: string } & PageReferenceV2 | { kind: 'external'; label: string; url: string })[] }>
  | Versioned<'itinerary', { stages: { day: number; title: string; description: string }[] }>
  | Versioned<'table', { caption: string; columns: string[]; rows: string[][] }>
  | Versioned<'cta', { heading: string; text?: string; label: string; target: PageReferenceV2 }>
  | Versioned<'related-content', { heading: string; items: PageReferenceV2[] }>
  | Versioned<'hero', { heading: string; text?: string; image: ImageV2 }>

/** Profiles that admit each component; absent means every profile. */
export const restrictedComponents: Partial<Record<ComponentType, readonly string[]>> = {
  hero: ['home', 'category-landing'],
  itinerary: ['tour', 'experience', 'generic'],
}

export function componentTypeForBlock(type: unknown): ComponentType | null {
  const value = type === 'governed-image' ? 'image' : type === 'selection' ? 'related-content' : type
  return typeof value === 'string' && (componentTypes as readonly string[]).includes(value) ? value as ComponentType : null
}
export function componentProfile(data: Record<string, unknown>): string {
  // Frozen v1 editorial routes keep their original block contract. They are
  // distinguishable from unified pages by their legacy kind and explicit route,
  // without category/slug derivation or a specialized profile.
  if ((data.profile == null || data.profile === 'generic') && !data.slug && data.primaryCategory == null &&
    typeof data.pathname === 'string' && ['institutional', 'commercial-hub', 'library'].includes(String(data.pageKind))) return 'legacy-v1'
  return data.pageKind === 'home' || data.pageKind === 'category-landing' ? data.pageKind
    : typeof data.profile === 'string' && data.profile ? data.profile : 'generic'
}
export function componentAllowed(type: unknown, profile: string): boolean {
  if (profile === 'legacy-v1') return true
  const component = componentTypeForBlock(type)
  return !component || !restrictedComponents[component] || restrictedComponents[component]!.includes(profile)
}

/** Configuration is a closed list of exact public hostnames, never URL patterns. */
export function externalImageHosts(value: unknown): string[] {
  if (value == null || value === '') return []
  if (typeof value !== 'string' || value.length > 2000) throw new ComponentPolicyError('url-not-allowed', 'Indique como máximo 32 dominios de imágenes externas.')
  const hosts = value.split(/\r?\n/).map(host => host.trim().toLowerCase()).filter(Boolean)
  if (hosts.length > 32 || new Set(hosts).size !== hosts.length) throw new ComponentPolicyError('url-not-allowed', 'No repita dominios ni supere 32 entradas.')
  for (const host of hosts) {
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) || host.includes('..')) throw new ComponentPolicyError('url-host', 'Indique un dominio exacto por línea, sin protocolo, ruta ni comodines.')
    validateExternalImage(`https://${host}/`, [host])
  }
  return hosts
}

export function acceptsVersion(type: ComponentType, version: unknown): boolean {
  return Number.isInteger(version) && (version as number) >= 1 && (version as number) <= componentSchemaVersions[type]
}

export class ComponentPolicyError extends Error {
  readonly code: 'url-invalid' | 'url-protocol' | 'url-host' | 'url-not-allowed' | 'video-provider' | 'video-id'
  constructor(code: ComponentPolicyError['code'], message: string) {
    super(message)
    this.code = code
  }
}

const ipv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/
const internalHost = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/

function parseHttps(value: unknown): URL {
  if (typeof value !== 'string' || value.length > 2000 || /[\x00-\x20\x7f]/.test(value)) {
    throw new ComponentPolicyError('url-invalid', 'Introduzca una dirección web válida, sin espacios.')
  }
  let url: URL
  try { url = new URL(value) } catch { throw new ComponentPolicyError('url-invalid', 'Introduzca una dirección web válida.') }
  if (url.protocol !== 'https:') throw new ComponentPolicyError('url-protocol', 'Solo se admiten direcciones seguras https://.')
  // A fully qualified trailing dot (localhost.) names the same host; reject it outright.
  const host = url.hostname.toLowerCase()
  if (url.username || url.password || url.port || host.endsWith('.') || host.startsWith('[') || ipv4.test(host) || !host.includes('.') || internalHost.test(host)) {
    throw new ComponentPolicyError('url-host', 'La dirección no puede apuntar a equipos internos, IP, puertos ni credenciales.')
  }
  return url
}

/** External links: https to a public host name. The CMS never fetches it. */
export function validateExternalLink(value: unknown): string {
  return parseHttps(value).toString()
}

/** External images: https and a host in the site's explicit allowlist. Never fetched by the CMS. */
export function validateExternalImage(value: unknown, allowedHosts: readonly string[]): string {
  const url = parseHttps(value)
  const host = url.hostname.toLowerCase()
  if (!allowedHosts.some(allowed => host === allowed.toLowerCase())) {
    throw new ComponentPolicyError('url-not-allowed', 'Este sitio no admite imágenes de ese dominio. Solicite su inclusión en Configuración › Medios externos.')
  }
  return url.toString()
}

const youtubeId = /^[A-Za-z0-9_-]{11}$/
const vimeoId = /^\d{6,12}$/

/** Stores only { provider, videoId }; editors never supply HTML or iframes. */
export function parseVideoUrl(value: unknown): { provider: VideoProvider; videoId: string } {
  const url = parseHttps(value)
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
  // Each admitted shape must match exactly: no extra segments and a single `v`,
  // so the stored id is the one the editor's URL unambiguously names.
  // Canonical path only, checked on the text the editor typed (before URL
  // normalization resolves dot segments, %2e or backslashes): plain segments,
  // single separators, no trailing slash.
  const raw = /^https:\/\/[^/?#\\]+(\/[^?#]*)/i.exec(String(value))?.[1] ?? ''
  if (!/^(?:\/[A-Za-z0-9_-]+)+$/.test(raw) || raw !== url.pathname) throw new ComponentPolicyError('video-id', 'No se reconoce el identificador del vídeo en la dirección indicada.')
  const parts = url.pathname.slice(1).split('/')
  const only = (expected: number, id: string | null | undefined, pattern: RegExp) => parts.length === expected && id && pattern.test(id) ? id : null
  let id: string | null = null
  let provider: VideoProvider
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    provider = 'youtube'
    if (parts[0] === 'watch') id = url.searchParams.getAll('v').length === 1 ? only(1, url.searchParams.get('v'), youtubeId) : null
    else if (['embed', 'shorts', 'live'].includes(parts[0] ?? '')) id = only(2, parts[1], youtubeId)
  } else if (host === 'youtu.be') {
    provider = 'youtube'
    id = only(1, parts[0], youtubeId)
  } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    provider = 'vimeo'
    id = parts[0] === 'video' ? only(2, parts[1], vimeoId) : only(1, parts[0], vimeoId)
  } else {
    throw new ComponentPolicyError('video-provider', 'Solo se admiten vídeos de YouTube o Vimeo.')
  }
  if (id) return { provider, videoId: id }
  throw new ComponentPolicyError('video-id', 'No se reconoce el identificador del vídeo en la dirección indicada.')
}
