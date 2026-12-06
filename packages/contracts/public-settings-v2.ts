import { validateExternalLink } from './components-v1.ts'
import { navigationItems, navigationSubItems, type PublicSettingsV1 } from './public-catalog-v1.ts'
import { exact, imageVariants, isPublicImage, type PublicImage } from './public-content-v1.ts'

import { publicPathnameLength } from './public-pathname-v1.ts'

export const settingsPathPattern = /^\/(?:[a-z0-9][a-z0-9_.-]*\/)*$/
export const isSettingsPath = (value: unknown) => typeof value === 'string' &&
  value.length <= publicPathnameLength && settingsPathPattern.test(value)

export const publicSettingsImageV2Path = '/public/v2/settings/image'
export const brandTones = ['natural', 'neutral'] as const
export const headerModes = ['brand', 'brand-and-tagline'] as const
export const socialNetworks = ['facebook', 'instagram', 'youtube', 'linkedin', 'tiktok', 'x'] as const
export const footerColumnLimit = 6
export const footerLinkLimit = 12
export const whatsappPattern = /^\+[1-9][0-9]{6,14}$/
export const contactEmailPattern = /^[^\s@<>:;/?#\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i
export const contactPhonePattern = /^\+?[0-9][0-9 ().-]{4,29}$/

type SiteSettingsBase = Omit<PublicSettingsV1, 'schemaVersion' | 'mainNavigation' | 'footerNavigation' | 'contact'>
export type PublicSettingsLink = { label: string } & (
  { kind: 'page' | 'category'; pathname: string } | { kind: 'external'; url: string }
)
type PublicSettingsGroup = { kind: 'group'; label: string; children: PublicSettingsLink[] }
export type PublicSettingsItem = (PublicSettingsLink & { children?: PublicSettingsLink[] }) | PublicSettingsGroup

export type PublicSettingsV2 = SiteSettingsBase & {
  schemaVersion: 2
  favicon: PublicImage | null
  brandTone?: typeof brandTones[number]
  headerMode?: typeof headerModes[number]
  contact?: NonNullable<PublicSettingsV1['contact']> & { whatsapp?: string; address?: string }
  socialLinks: { network: typeof socialNetworks[number]; url: string }[]
  mainNavigation: PublicSettingsItem[]
  footerNavigation: PublicSettingsItem[]
  footerColumns: { heading: string; links: PublicSettingsLink[] }[]
}

export function isSettingsExternalURL(value: unknown): value is string {
  try { return typeof value === 'string' && validateExternalLink(value) === value } catch { return false }
}

function isLink(value: unknown, optional: string[] = []): value is PublicSettingsLink {
  if (!value || typeof value !== 'object') return false
  const kind = Reflect.get(value, 'kind')
  return kind === 'external'
    ? exact(value, ['kind', 'label', 'url'], optional) && typeof value.label === 'string' && isSettingsExternalURL(value.url)
    : (kind === 'page' || kind === 'category') &&
      exact(value, ['kind', 'label', 'pathname'], optional) && typeof value.label === 'string' && isSettingsPath(value.pathname)
}

function links(value: unknown, maximum: number): value is PublicSettingsLink[] {
  return Array.isArray(value) && value.length <= maximum && value.every(link => isLink(link))
}

function navigation(value: unknown) {
  return Array.isArray(value) && value.length <= navigationItems && value.every(row =>
    exact(row, ['kind', 'label', 'children']) && row.kind === 'group' && typeof row.label === 'string' &&
      links(row.children, navigationSubItems) && row.children.length > 0 ||
    isLink(row, ['children']) && (!('children' in row) || links(row.children, navigationSubItems)))
}

function isPublicFavicon(value: unknown): value is PublicImage {
  if (!exact(value, ['title', 'alt', 'urls']) || typeof value.title !== 'string' || typeof value.alt !== 'string') return false
  const urls = value.urls
  return exact(urls, imageVariants) && imageVariants.every(variant => {
    const url = urls[variant]
    return typeof url === 'string' && url.startsWith(publicSettingsImageV2Path + '?')
  })
}

const optionalText = (value: unknown) => value === undefined || typeof value === 'string'

export function isPublicSettingsV2(value: unknown): value is PublicSettingsV2 {
  return exact(value, ['schemaVersion', 'siteId', 'title', 'locale', 'market', 'logo', 'favicon', 'socialLinks', 'mainNavigation',
    'footerNavigation', 'footerColumns'], ['tagline', 'contact', 'seo', 'brandTone', 'headerMode']) &&
    value.schemaVersion === 2 && typeof value.siteId === 'string' && typeof value.title === 'string' && optionalText(value.tagline) &&
    (value.locale === 'en' || value.locale === 'es' || value.locale === 'pt') && typeof value.market === 'string' &&
    (value.logo === null || isPublicImage(value.logo)) && (value.favicon === null || isPublicFavicon(value.favicon)) &&
    (value.brandTone === undefined || brandTones.some(tone => tone === value.brandTone)) &&
    (value.headerMode === undefined || headerModes.some(mode => mode === value.headerMode)) &&
    (value.contact === undefined || exact(value.contact, [], ['name', 'email', 'phone', 'address', 'whatsapp']) &&
      ['name', 'email', 'phone', 'address'].every(key => optionalText(Reflect.get(value.contact as object, key))) &&
      (value.contact.whatsapp === undefined || typeof value.contact.whatsapp === 'string' && whatsappPattern.test(value.contact.whatsapp))) &&
    (value.seo === undefined || exact(value.seo, [], ['title', 'description', 'indexIntent']) &&
      optionalText(value.seo.title) && optionalText(value.seo.description) &&
      (value.seo.indexIntent === undefined || value.seo.indexIntent === 'unspecified' || value.seo.indexIntent === 'noindex')) &&
    Array.isArray(value.socialLinks) && value.socialLinks.length <= socialNetworks.length &&
    value.socialLinks.every(item => exact(item, ['network', 'url']) && socialNetworks.some(network => network === item.network) &&
      isSettingsExternalURL(item.url)) &&
    navigation(value.mainNavigation) && navigation(value.footerNavigation) &&
    Array.isArray(value.footerColumns) && value.footerColumns.length <= footerColumnLimit &&
    value.footerColumns.every(column => exact(column, ['heading', 'links']) && typeof column.heading === 'string' && links(column.links, footerLinkLimit))
}
