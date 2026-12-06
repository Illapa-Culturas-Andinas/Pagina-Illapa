import type { Locale } from '../../i18n'

export type QaRenderContext = {
  locale: Locale
  cmsOrigin: string | null
  href: (pathname: string) => string | null
}

/** Builds a QA-scoped internal link for the given market locale and canonical CMS pathname. */
export function qaRouteHref(locale: Locale, pathname: string): string {
  const clean = pathname.replace(/\/+/g, '/')
  const normalized = clean.startsWith('/') ? clean : `/${clean}`
  const withTrailing = normalized.endsWith('/') ? normalized : `${normalized}/`
  return `/qa/${locale}${withTrailing}`
}

/** Validates that an external link uses HTTPS without embedded credentials. */
export function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

const dayLabels: Record<Locale, string> = {
  en: 'Day',
  es: 'Día',
  pt: 'Dia',
}

export function formatDayLabel(locale: Locale, day: number): string {
  return `${dayLabels[locale]} ${day}`
}

const breadcrumbLabels: Record<Locale, string> = {
  en: 'Breadcrumb',
  es: 'Ruta de navegación',
  pt: 'Navegação',
}

export function getBreadcrumbLabel(locale: Locale): string {
  return breadcrumbLabels[locale]
}
