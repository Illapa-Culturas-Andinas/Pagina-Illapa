import type { SiteLocale } from '@platform/contracts/content'
import type { Entry, Snapshot } from './types.ts'

/**
 * Lo que falta o está mal en WordPress, escrito aparte para no tocar el sitio anterior ni su copia.
 * Va en `correcciones.json`, junto a `snapshot.json`; cualquier parte puede faltar.
 */
export type Corrections = {
  /** Dirección de la página o del listado → título, descripción y permiso para los buscadores. Sustituyen a los que tenga. */
  seo?: Record<string, { title?: string; description?: string; noindex?: boolean }>
  /** Enlaces que ya no abren, según el idioma de la página que los lleva: dirección antigua → nueva. */
  links?: Partial<Record<SiteLocale, Record<string, string>>>
  /** Direcciones que no se traen, como un mapa del sitio escrito a mano. Necesitan una redirección. */
  skip?: string[]
  /** Lugar que un mapa de Google busca por su nombre → latitud y longitud. */
  places?: Record<string, [number, number]>
  /** Páginas que ya están en el CMS: idioma y ruta → descripción. Solo se escribe en las que no tienen ninguna. */
  fill?: Partial<Record<SiteLocale, Record<string, string>>>
  /** Título para buscadores de páginas que ya están: idioma y ruta → [título que tienen hoy, título nuevo]. Con otro, no se toca. */
  titles?: Partial<Record<SiteLocale, Record<string, [string, string]>>>
}

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).replace(/\s+/g, ' ').trim()
  } catch {
    return value
  }
}

export function correct(snapshot: Snapshot, { seo = {}, links = {}, skip = [], places = {} }: Corrections): Snapshot {
  const correctHtml = ({ html, locale }: Entry) =>
    html
      .replace(/(\shref=")([^"]+)(")/g, (whole, before: string, url: string, after: string) => {
        const target = links[locale]?.[url]
        return target ? before + target + after : whole
      })
      // Con las coordenadas en la dirección, el mapa se convierte como uno incrustado con ellas.
      .replace(/(<iframe[^>]*\ssrc="[^"]*[?&](?:amp;)?q=)([^"&]*)/g, (whole, _before: string, query: string) => {
        const place = places[decoded(query)]
        return place ? `${whole}!2d${place[1]}!3d${place[0]}` : whole
      })
  // Un listado que no está en la copia (no abría, o era una página vacía) también puede recibir su descripción.
  const sections = new Map(snapshot.sections.map(section => [section.url, section]))
  const pages = new Set(snapshot.entries.map(entry => entry.url))
  for (const [url, { description }] of Object.entries(seo))
    if (description && !pages.has(url)) sections.set(url, { ...sections.get(url), url, description })
  return {
    ...snapshot,
    sections: [...sections.values()],
    entries: snapshot.entries
      .filter(entry => !skip.includes(entry.url))
      .map(entry => {
        const own = seo[entry.url]
        return {
          ...entry,
          html: correctHtml(entry),
          ...(own && { seo: { title: entry.title, noindex: false, ...entry.seo, ...own } }),
        }
      }),
  }
}
