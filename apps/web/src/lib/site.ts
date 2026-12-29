import { withoutTrailingSlash } from '@platform/kernel/env'
import type { SiteLocale } from '@platform/contracts/content'

/**
 * Cada despliegue de la web sirve UN sitio (un mercado), el que indica SITE_ID. Su idioma,
 * su menú y la dirección de los demás mercados los entrega el CMS: aquí no hay lista de
 * mercados ni nombres de empresa.
 */
export const siteId = () => process.env.SITE_ID || 'main'

/** El sitio de este despliegue, con el idioma que declara en el CMS. */
export type Market = { siteId: string; locale: SiteLocale }
export const marketOf = (site: { locale: SiteLocale } | null): Market => ({
  siteId: siteId(),
  locale: site?.locale ?? 'en',
})

export const isExternal = (url: string) => /^https?:/i.test(url)
/** Ruta dentro del sitio para los segmentos de una URL. */
export const pathOf = (segments: readonly string[] = []) => (segments.length ? `/${segments.join('/')}/` : '/')
/** Origen público de la API de consultas; sin él, el contacto va por WhatsApp o correo. */
export const apiUrl = () => withoutTrailingSlash(process.env.API_PUBLIC_URL ?? '') || undefined
/** Clave pública de Cloudflare Turnstile; sin ella, los formularios no llevan comprobación contra robots. */
export const turnstileKey = () => process.env.TURNSTILE_SITE_KEY?.trim() || undefined
/** Dirección del CMS para el servidor de la web (red interna). */
export const cmsBaseUrl = () => withoutTrailingSlash(process.env.CMS_BASE_URL || 'http://localhost:3001')
/** Dirección del CMS que ve el navegador: de ahí salen las imágenes. */
export const cmsPublicUrl = () => withoutTrailingSlash(process.env.CMS_PUBLIC_URL || '') || cmsBaseUrl()
