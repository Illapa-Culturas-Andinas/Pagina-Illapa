import { parse } from 'parse5'
import type { Link, SiteLocale } from '@platform/contracts/content'
import type { Links } from './convert.ts'
import { attribute, byClass, calm, find, isElement, visible, type Element } from './html.ts'

/**
 * Menú y pie de WordPress, leídos de la portada. Sin ellos, las páginas que solo se enlazaban desde ahí
 * quedarían sin ningún enlace, y los buscadores dejan de visitarlas. Función pura.
 */
export type Navigation = {
  menu: (Link & { children: Link[] })[]
  secondaryMenu: Link[]
  footerColumns: { title: string; links: Link[] }[]
}

/** Topes del CMS (`collections/sites`). */
const max = { secondary: 6, children: 12, column: 12 }

const titles: Record<SiteLocale, { tours: string; info: string; explore: string }> = {
  en: { tours: 'Tours', info: 'Useful information', explore: 'Explore' },
  es: { tours: 'Tours', info: 'Información útil', explore: 'Explora' },
  pt: { tours: 'Passeios', info: 'Informação útil', explore: 'Explore' },
}

/** `sections`: las secciones del sitio; `loose`: páginas sueltas que nada más enlaza, como el libro de reclamaciones. */
export function navigationOf(
  html: string,
  locale: SiteLocale,
  links: Links,
  extra: { sections: Link[]; loose: Link[] },
): Navigation | null {
  const page = parse(html).childNodes.filter(isElement).at(-1)
  const [mega] = byClass(page, 'oxy-mega-menu')
  if (!page || !mega) return null

  /** Enlaces a páginas publicadas de este mercado, sin repetir. */
  const own = (nodes: Element[]): Link[] => {
    const found = nodes.flatMap(node => {
      const target = links((attribute(node, 'href') ?? '').replace(/#$/, ''))
      const label = calm(visible(node)).replace(/\.$/, '')
      return label && target && !target.broken && target.url.startsWith('/') ? [{ label, url: target.url }] : []
    })
    return found.filter((link, index) => found.findIndex(item => item.url === link.url) === index)
  }

  const menu: Navigation['menu'] = []
  const direct: Link[] = []
  for (const entry of byClass(mega, 'oxy-mega-dropdown')) {
    const [head, ...inner] = find(entry, ['a'])
    const label = calm(visible(byClass(head, 'oxy-mega-dropdown_link-text')[0]))
    const children = own(inner)
    // El enlace a «todos» se repite en cada columna del desplegable: es el destino de la propia entrada.
    const all = inner.flatMap(node => own([node])).at(-1)?.url
    if (all) menu.push({ label, url: all, children: children.filter(link => link.url !== all).slice(0, max.children) })
    else direct.push(...own([head]))
  }

  // Cabecera: lo que hay antes de la portada, sin el menú. Pie: la última sección, con el contacto en medio.
  const all = find(page, ['a'])
  const [cover] = byClass(page, 'sliderHome')
  const start = cover ? all.indexOf(find(cover, ['a'])[0]) : 0
  const inMenu = new Set(find(mega, ['a']))
  const header = own(all.slice(0, Math.max(0, start)).filter(node => !inMenu.has(node)))
  const footer = find(find(page, ['section']).at(-1) ?? page, ['a'])
  const contact = footer.findIndex(node => attribute(node, 'href')?.startsWith('https://wa.me/'))
  const text = titles[locale]
  const info = own(footer.slice(contact + 1))
  const secondaryMenu = [...direct, ...header].slice(0, max.secondary)
  const listed = new Set([...own(footer), ...secondaryMenu].map(link => link.url))
  const missing = (links: Link[]) => links.filter(link => !listed.has(link.url))
  return {
    menu,
    secondaryMenu,
    footerColumns: [
      { title: text.tours, links: own(footer.slice(0, Math.max(0, contact))) },
      { title: text.explore, links: missing(extra.sections) },
      { title: text.info, links: [...info, ...missing(extra.loose)] },
    ]
      .map(column => ({ ...column, links: column.links.slice(0, max.column) }))
      .filter(column => column.links.length),
  }
}
