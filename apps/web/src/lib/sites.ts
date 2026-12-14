import type { SiteLocale } from '../../../../packages/contracts/content.ts'

/**
 * Mercados que sirve esta web. Hoy los tres comparten despliegue y se distinguen por el
 * primer segmento de la ruta; cuando cada uno tenga su dominio bastará con cambiar aquí
 * su `prefix`. El contenido de cada sitio lo decide el CMS, nunca este archivo.
 */
export type Market = { siteId: string; locale: SiteLocale; prefix: '' | `/${string}`; label: string }

export const markets: readonly Market[] = [
  { siteId: 'illapa-en', locale: 'en', prefix: '', label: 'English' },
  { siteId: 'illapa-es', locale: 'es', prefix: '/es', label: 'Español' },
  { siteId: 'illapa-pt', locale: 'pt', prefix: '/pt', label: 'Português' },
]

export const marketById = (siteId: string) => markets.find(market => market.siteId === siteId)

/** Mercado y ruta dentro del sitio para los segmentos de una URL. */
export function resolveRoute(segments: readonly string[] = []): { market: Market; path: string } {
  const prefixed = markets.find(market => market.prefix && market.prefix === `/${segments[0]}`)
  const rest = prefixed ? segments.slice(1) : segments
  return { market: prefixed ?? markets[0], path: rest.length ? `/${rest.join('/')}/` : '/' }
}

/** Enlace del CMS → URL de esta web. Las rutas del sitio reciben el prefijo de su mercado. */
export function href(market: Market, url: string): string {
  return url.startsWith('/') ? `${market.prefix}${url}` : url
}
export const isExternal = (url: string) => /^https?:/i.test(url)
