import type { SeoGrant } from '@platform/contracts/client'
import type { TokenClaims } from '@platform/kernel/token'
import { ApiFault } from '../../core/fault.js'

export interface Period {
  current: { from: string; to: string }
  previous: { from: string; to: string }
}

const day = 24 * 60 * 60 * 1000
/** Search Console tarda unos tres días en dar por buenos sus datos. */
const settled = 3

/** Los últimos `days` días con datos completos y los mismos días justo antes. */
export function periodOf(days: number, now = Date.now()): Period {
  const at = (back: number) => new Date(now - back * day).toISOString().slice(0, 10)
  return {
    current: { from: at(settled + days - 1), to: at(settled) },
    previous: { from: at(settled + 2 * days - 1), to: at(settled + days) },
  }
}

/** Un número venga como venga: las API de Google y Clarity mezclan números y textos. */
export const safeNumber = (value: unknown): number => {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(number) ? number : 0
}

/** Los nombres del sitio, con y sin `www`, y su carpeta si comparte dominio. */
export function hostsOf(url: string): { hosts: string[]; path: string } {
  const { hostname, pathname } = new URL(url)
  const bare = hostname.replace(/^www\./, '')
  return { hosts: [bare, `www.${bare}`], path: pathname === '/' ? '' : pathname }
}

/** Expresión (RE2) con las páginas de un sitio. */
export function pagePattern(url: string): string {
  const { hosts, path } = hostsOf(url)
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return `^https?://(www\\.)?${literal(hosts[0]!)}(:\\d+)?${path ? `${literal(path.replace(/\/$/, ''))}(/|$)` : '/'}`
}

/** Lo que se puede leer, con la dirección de los resultados ya decidida. */
export type ReadGrant = SeoGrant & { measured: string }

const properties = /^(sc-domain:[a-z0-9.-]+|https?:\/\/\S+)$/

/** Lo que el CMS firmó en el token sobre el sitio; sin eso no hay nada que leer. */
export function grantOf(claims: TokenClaims): ReadGrant {
  const grant = claims.seo as Partial<SeoGrant> | undefined
  const text = (value: unknown, shape: RegExp) => (typeof value === 'string' && shape.test(value) ? value : undefined)
  const siteId = text(grant?.siteId, /^[a-z][a-z0-9-]{1,39}$/)
  const address = (value: unknown) => {
    const found = text(value, /^https?:\/\/\S+$/)
    return found && URL.canParse(found) ? found : undefined
  }
  const url = address(grant?.url)
  if (!siteId || !url) throw new ApiFault('forbidden', 403)
  return {
    siteId,
    url,
    measured: address(grant?.measured) ?? url,
    searchConsole: text(grant?.searchConsole, properties),
    analytics: text(grant?.analytics, /^\d{4,15}$/),
  }
}

/** Si una dirección es del sitio: el mismo origen y dentro de su carpeta. */
export function belongs(address: string, site: string): boolean {
  if (!URL.canParse(address)) return false
  const [asked, own] = [new URL(address), new URL(site)]
  const folder = own.pathname.replace(/\/$/, '')
  return (
    asked.origin === own.origin &&
    !asked.username &&
    (asked.pathname === folder || asked.pathname.startsWith(`${folder}/`))
  )
}
