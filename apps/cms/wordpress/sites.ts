import type { SiteLocale } from '@platform/contracts/content'

type NewSite = { siteId: string; locale: SiteLocale; url: string }

/**
 * Los sitios de «illapa-es=https://es.ejemplo.com illapa-pt=https://pt.ejemplo.com» que aún no están en el CMS. El
 * idioma sale del final del identificador. Uno que ya existe se queda como esté, también su dirección.
 */
export function missingSites(value: string | undefined, existing: { siteId: string; locale: string }[]): NewSite[] {
  return (value ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map(item => {
      const [, siteId, locale, url] = /^([a-z][a-z0-9-]*-(en|es|pt))=(https?:\/\/[a-z0-9.:-]+)$/.exec(item) ?? []
      if (!siteId) throw new Error(`Sitio no válido: «${item}». Se espera illapa-es=https://es.ejemplo.com.`)
      return { siteId, locale: locale as SiteLocale, url }
    })
    .filter(site => !existing.some(({ siteId, locale }) => siteId === site.siteId || locale === site.locale))
}
