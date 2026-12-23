import { parse } from 'parse5'
import type { IconName, Link, SiteLocale } from '@platform/contracts/content'
import { convert, imagesOf, type Converted, type Links } from './convert.ts'
import { attribute, byClass, byId, clean, elements, find, isElement, textOf, visible, type Element } from './html.ts'
import type { Block, SourceImage, Warning } from './types.ts'

/**
 * Lee la portada hecha con el constructor visual (Oxygen). Las tres salen de la misma plantilla: cada
 * sección conserva su identificador en todos los idiomas. Función pura.
 */
const section = {
  intro: 'nextSeccion',
  figures: 'div_block-43786-8560',
  cta: 'section-218-8560',
  reasons: 'section-325-8560',
  commitments: 'section-21909-8560',
  guide: 'section-26639-8560',
  reviews: 'section-1060-8560',
}
/** Grupos de tours: una sección con el título y otra con las tarjetas. */
const tourGroups = [
  { head: 'section-15170-8560', cards: 'section-19156-8560', badge: 'best' },
  { head: 'section-44845-8560', cards: 'section-52691-8560', badge: 'family' },
  { head: 'section-46-8560', cards: 'section-21023-8560' },
  { head: 'section-224-8560', cards: 'section-58526-8560', badge: 'culture' },
] as const

/** Textos que el original deja en inglés en los tres idiomas, o que no tiene. */
const texts: Record<SiteLocale, { best: string; family: string; culture: string; guide: string }> = {
  en: { best: 'Best seller', family: 'Family', culture: 'Culture', guide: 'Visit the travel guide' },
  es: { best: 'Más vendido', family: 'En familia', culture: 'Cultura', guide: 'Ver la guía de viaje' },
  pt: { best: 'Mais vendido', family: 'Em família', culture: 'Cultura', guide: 'Ver o guia de viagem' },
}
const icons: IconName[] = ['travelers', 'route', 'shield', 'calendar', 'hiker']

/** Fondos puestos en la hoja de estilos, no en la página: carpeta y nombre dentro de `uploads`. */
const ctaImage = '2026/04/Hospedaje.webp'
const commitmentImages = [
  '2024/10/Millon-de-Arboles-Machu-Picchu.jpg',
  '2024/10/Vivienda-mejorada.jpg',
  '2024/10/Proyecto-plantas-nativas.jpg',
  '2022/04/casa-p.jpg',
  '2024/10/Proyecto-jardin-botanico.jpg',
  '2024/10/Recoleccion-de-residuos-solidos.jpg',
]

/** Los logotipos de socios y certificaciones no tienen texto alternativo en el original. */
const logoNames: Record<string, string> = {
  'ccmp2.jpg': 'Cámara de Comercio de Mujeres Peruanas',
  'women-owned.jpg': 'Women Owned',
  'aatc-logo.jpg': 'AATC',
  'patronato-logo.jpg': 'Patronato de Cultura Machupicchu',
  'mincetur-logo.jpg': 'Mincetur',
  'sernanp-logo.jpg': 'Sernanp',
  'grimod.jpg': 'GRI',
  'iso-14001-logo.jpg': 'ISO 14001',
  'iso-9001-logo.jpg': 'ISO 9001',
  'safetravels-logo.jpg': 'Safe Travels',
  'promperu-logo.jpg': 'PromPerú',
  'tourcert-logo.png': 'TourCert',
  'covidcontrol-logo.jpg': 'CovidControl',
  'unnamed.jpg': 'Gercetur',
  'logo-ccc-1.png': 'Cámara de Comercio de Cusco',
}

/** «CONTROL DE CALIDAD» → «Control de calidad»: las mayúsculas son cosa del diseño. */
const calm = (value: string) => (value === value.toUpperCase() ? value.charAt(0) + value.slice(1).toLowerCase() : value)
const label = (node: Element) => calm(visible(node).replace(/\s*→$/, ''))

/** Título en dos líneas: la primera, ligera; la segunda va en su propio `span`. */
function titleOf(node?: Element) {
  const [title] = node ? find(node, ['h2']) : []
  const [strong] = title ? find(title, ['span']) : []
  if (!title || !strong) return { heading: visible(title) || undefined }
  const kicker = title.childNodes.filter(child => child !== strong).map(textOf)
  return { kicker: clean(kicker.join('')) || undefined, heading: visible(strong) }
}
const textBlocks = (node?: Element) => byClass(node, 'ct-text-block').map(visible).filter(Boolean)

/** Componentes de la portada, o `null` si la página no es una portada de esa plantilla. */
export function homeOf(html: string, locale: SiteLocale, links: Links): Converted | null {
  const page = parse(html).childNodes.filter(isElement).at(-1)
  const [cover] = byClass(page, 'sliderHome')
  const intro = byId(page, section.intro)
  if (!page || !cover || !intro) return null
  const warnings: Warning[] = []
  const own = texts[locale]

  const linkOf = (node?: Element): Link | undefined => {
    const target = node && links(attribute(node, 'href') ?? '')
    if (!node || !target) return undefined
    if (target.broken) warnings.push({ kind: 'enlace-roto', detail: target.url })
    return { label: label(node), url: target.url }
  }
  const [photo] = imagesOf(cover)
  const uploads = photo?.url.replace(/\/uploads\/.*/, '/uploads/')
  const background = (file: string | undefined, alt: string): SourceImage | undefined =>
    file && uploads ? { url: uploads + file, alt } : undefined

  const paragraph = textBlocks(intro)[0] ?? ''
  const [body] = convert(`<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`, links).blocks
  const figures = elements(byId(intro, section.figures)).map(textBlocks)

  const tours = tourGroups.map(({ head, cards, ...group }): Block => {
    const box = byId(page, cards)
    const [list] = byClass(box, 'oxy-dynamic-list')
    const inside = list ? find(list, ['a']) : []
    const pages = inside.flatMap(link => {
      const target = links(attribute(link, 'href') ?? '')
      if (target && !target.broken && target.url.startsWith('/')) return [target.url]
      warnings.push({ kind: 'tarjeta-omitida', detail: attribute(link, 'href') ?? '' })
      return []
    })
    return {
      blockType: 'page-cards',
      ...titleOf(byId(page, head)),
      text: textBlocks(byId(page, head))[0],
      style: 'tours',
      layout: pages.length > 3 ? 'carousel' : 'grid',
      badge: 'badge' in group ? own[group.badge] : undefined,
      source: 'manual',
      pages: [...new Set(pages)],
      more: linkOf(box && find(box, ['a']).find(link => !inside.includes(link))),
    }
  })

  const cta = byId(page, section.cta)
  const ctaTitle = visible(byClass(cta, 'ct-headline')[0])
  const reasons = byId(page, section.reasons)
  const commitments = byId(page, section.commitments)
  const guide = byId(page, section.guide)

  /** Socios y certificaciones: dos columnas con título y logotipos. */
  const [partner] = find(page, ['img']).filter(img => attribute(img, 'src')?.endsWith('/ccmp2.jpg'))
  let strip = partner
  while (strip && strip.tagName !== 'section') strip = strip.parentNode as Element
  const columns = elements(elements(strip)[0]).map((column): Block => {
    const items = imagesOf(column).flatMap(({ url }) => {
      const name = logoNames[url.split('/').at(-1)!]
      return name ? [{ name, image: { url, alt: name } }] : []
    })
    return { blockType: 'logos', heading: textBlocks(column)[0], items }
  })
  const seals = imagesOf(byClass(intro, 'slide-track')[0]).map(image => ({
    name: image.alt.replace(/^logo\s+/i, ''),
    image,
  }))

  if (byId(page, section.reviews))
    warnings.push({ kind: 'opiniones-sin-traer', detail: 'eran de Tripadvisor: use el componente «Reseñas»' })

  const blocks: Block[] = [
    {
      blockType: 'hero',
      heading: visible(find(cover, ['h1'])[0]),
      text: visible(find(cover, ['p'])[0]) || undefined,
      image: photo,
      buttons: byClass(cover, 'btnHero').flatMap(link => linkOf(link) ?? []),
    },
    { ...(body as Extract<Block, { blockType: 'rich-text' }>), ...titleOf(intro) },
    {
      blockType: 'stats',
      items: figures.map(([value, name, text], index) => ({ value, label: name, text, icon: icons[index] })),
    },
    { blockType: 'logos', items: seals },
    ...tours,
    {
      blockType: 'cta',
      heading: ctaTitle,
      text: textBlocks(cta)[0],
      button: linkOf(byClass(cta, 'ct-link-button')[0]),
      image: background(ctaImage, ctaTitle),
    },
    {
      blockType: 'features',
      style: 'overlay',
      ...titleOf(reasons),
      text: textBlocks(reasons)[0],
      items: byClass(reasons, 'us-conten').map(item => {
        const title = calm(visible(byClass(item, 'ct-headline')[0]))
        const [image] = imagesOf(item.parentNode as Element)
        return { title, text: textBlocks(item)[0], image: image && { ...image, alt: title } }
      }),
    },
    {
      blockType: 'features',
      style: 'cards',
      ...titleOf(commitments),
      text: textBlocks(commitments)[0],
      items: byClass(commitments, 'cell').map((cell, index) => {
        const [first, second, text] = textBlocks(cell)
        const title = `${first} ${second}`
        const link = linkOf(byClass(cell, 'ct-link-button')[0])
        return { title, text, image: background(commitmentImages[index], title), link }
      }),
    },
    {
      blockType: 'page-cards',
      ...titleOf(guide),
      text: textBlocks(guide)[0],
      style: 'posts',
      layout: 'carousel',
      // Eran las últimas del blog: así una nueva aparece sola.
      source: 'auto',
      autoFrom: 'category',
      category: '/blog/',
      autoLimit: 24,
      more: { label: own.guide, url: '/blog/' },
    },
    ...columns,
  ]
  return { blocks, warnings }
}
