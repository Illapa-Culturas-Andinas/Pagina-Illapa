import { parse, serialize } from 'parse5'
import type { SiteLocale } from '@platform/contracts/content'
import { convert, originalImage, type Converted, type Links } from './convert.ts'
import {
  attribute,
  childrenOf,
  clean,
  find,
  hasClass,
  isElement,
  select,
  textOf,
  wordsLost,
  type Element,
} from './html.ts'
import type { Block, ItineraryDay, SourceImage, Warning } from './types.ts'

/**
 * Lee la ficha de un tour hecha con el constructor visual (Oxygen). Su contenido no está en el editor
 * de WordPress, solo en la página publicada, pero todas las fichas salen de una misma plantilla: cada
 * sección conserva su identificador y su orden. Función pura.
 */
const section = {
  /** Columna de contenido: detalles, resumen, itinerario, incluye, precios, lugares, antes de ir y preguntas. */
  main: 'div_block-44-8567',
  bar: 'section-40-8567',
  advisor: 'div_block-140-8567',
  related: 'div_block-146-8567',
}

/** Títulos y textos iguales en todas las fichas. No se copian: en el original algunos están en otro idioma. */
const texts = {
  en: {
    before: 'Before you go',
    bring: 'What to bring',
    places: 'Places to visit',
    faq: 'Frequently asked questions',
    person: 'Per person',
    note: 'Price valid for bookings of at least 2 people',
    book: 'Book now',
  },
  es: {
    before: 'Antes de ir',
    bring: 'Qué llevar',
    places: 'Lugares que visitar',
    faq: 'Preguntas frecuentes',
    person: 'Por persona',
    note: 'Precio válido para reservas de al menos 2 personas',
    book: 'Reservar ahora',
  },
  pt: {
    before: 'Antes de ir',
    bring: 'O que levar',
    places: 'Lugares para visitar',
    faq: 'Perguntas frequentes',
    person: 'Por pessoa',
    note: 'Preço válido para reservas de no mínimo 2 pessoas',
    book: 'Reservar agora',
  },
} satisfies Record<SiteLocale, Record<string, string>>

const maxDayImages = 6
const maxGallery = 24

const visible = (node?: Element) => (node ? clean(textOf(node)) : '')
const byClass = (node: Element | undefined, name: string) => (node ? select(node, item => hasClass(item, name)) : [])
const byId = (node: Element | undefined, id: string) =>
  node ? select(node, item => attribute(item, 'id') === id)[0] : undefined
const elements = (node?: Element) => (node ? childrenOf(node).filter(isElement) : [])
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const same = (one: string, other: string) => !wordsLost(one, other).length && !wordsLost(other, one).length

/** `1.320` y `1,420` son miles: ningún precio de las fichas lleva decimales. */
const amount = (value: string) => Number(value.replace(/[.,](?=\d{3}\b)/g, '').match(/\d+/)?.[0]) || undefined

const imagesOf = (node: Element | undefined): SourceImage[] => {
  const found = (node ? find(node, ['img']) : []).flatMap(img => {
    const src = attribute(img, 'src') ?? ''
    return /^https:/.test(src) ? [{ url: originalImage(src), alt: clean(attribute(img, 'alt') ?? '') }] : []
  })
  return found.filter((image, index) => found.findIndex(item => item.url === image.url) === index)
}

/** Texto de un bloque con formato, un párrafo por línea. */
const paragraphs = (nodes: Element[]) =>
  nodes
    .flatMap(node => {
      const inner = find(node, ['p', 'li', 'h2', 'h3', 'h4'])
      return inner.length ? inner : [node]
    })
    .map(visible)
    .filter(Boolean)

/** `Altitud de Paracas` y `Mollepata Altitud` → el lugar. */
const placeOf = (label: string) =>
  label
    .replace(/^(altitude?|elevation|elevaci[oó]n|elevação)\s+((of|de|del|do|da|la|the|el)\s+)*/i, '')
    .replace(/\s*\b(altitude?|elevation)$/i, '')

function dayOf(node: Element, summary: string): ItineraryDay {
  const [head, heading, text] = elements(node)
  const title = visible(byClass(head, 'ct-text-block')[1]).replace(/\.$/, '')
  const activity = visible(heading).replace(/\.$/, '')
  const facts = {
    meals: [] as string[],
    accommodation: [] as string[],
    altitude: [] as string[],
    other: [] as string[],
  }
  for (const icon of byClass(node, 'ct-image')) {
    const cell = icon.parentNode as Element
    const [label, value] = byClass(cell, 'ct-text-block').map(visible)
    if (!value) continue
    const name = attribute(icon, 'src') ?? ''
    if (name.includes('almuerzo')) facts.meals.push(value)
    else if (name.includes('dormido')) facts.accommodation.push(value)
    else if (name.includes('altitud')) facts.altitude.push(`${placeOf(label)} ${value}`.trim())
    else facts.other.push(`${label}: ${value}`)
  }
  const body = paragraphs(byClass(text, 'oxy-rich-text'))
  const join = (values: string[]) => [...new Set(values)].join(' · ') || undefined
  return {
    title: title || activity,
    summary: summary || undefined,
    description:
      [...(title && activity && !same(title, activity) ? [activity] : []), ...body, ...facts.other].join('\n') ||
      undefined,
    meals: join(facts.meals),
    accommodation: join(facts.accommodation),
    altitude: join(facts.altitude),
    images: imagesOf(byClass(node, 'img_carousel')[0]).slice(0, maxDayImages),
  }
}

/** «Antes de ir» y «Qué llevar»: en el original, dos pestañas; aquí, texto seguido. */
function advice(node: Element, locale: SiteLocale, links: Links) {
  const [before, bring] = byClass(node, 'oxy-tab-content')
  const lists = byClass(bring, 'pack-content')
  const packing = byClass(bring, 'pack-tab').flatMap((tab, index) => {
    const items = byClass(lists[index], 'pack-card').map(card => `<li>${escape(visible(card))}</li>`)
    const name = childrenOf(tab).filter(child => child.nodeName === '#text')
    return items.length ? [`<h4>${escape(clean(name.map(textOf).join(' ')))}</h4><ul>${items.join('')}</ul>`] : []
  })
  const heading = packing.length ? `<h3>${texts[locale].bring}</h3>` : ''
  return convert((before ? serialize(before) : '') + heading + packing.join(''), links)
}

/** Componentes de la ficha, o `null` si la página no sale de esa plantilla. */
export function tourOf(html: string, locale: SiteLocale, links: Links): Converted | null {
  const page = parse(html).childNodes.filter(isElement).at(-1)
  const main = byId(page, section.main)
  const sections = elements(main)
  if (!page || !main || sections.length !== 9) return null
  const [, details, summary, itinerary, includes, prices, places, before, questions] = sections
  const own = texts[locale]
  const warnings: Warning[] = []
  const warn = (kind: string, detail: string) => void warnings.push({ kind, detail })

  const siblings = elements(byId(page, section.bar)?.parentNode as Element | undefined)
  const [cover, bar] = siblings
  const figures = byClass(cover, 'ct-span').map(visible)
  const facts = byClass(bar, 'ct-headline').map(visible)
  const fact = (pattern: RegExp) => facts.find(value => pattern.test(value))
  const nights = fact(/no(ch|it)e|night/i)
  const group = fact(/person|people|pessoa/i)
  const altitude = fact(/\d\s*m\b/i)
  const difficulty = facts.find(value => value && ![nights, group, altitude].includes(value))

  const [summaryHeads, summaryTexts] = [0, 1].map(part =>
    elements(summary)
      .slice(1)
      .map(day => visible(elements(day)[part])),
  )
  const days = elements(itinerary)
    .filter(node => node.tagName === 'div')
    .map((node, index) => dayOf(node, summaryTexts[index] ?? ''))
  const written = Number(/\d+/.exec(figures[0] ?? '')?.[0]) || undefined
  if (days.length !== (written ?? days.length) || summaryHeads.length !== days.length)
    warn(
      'dias-no-coinciden',
      `la portada dice ${figures[0]}, el resumen ${summaryHeads.length}, el itinerario ${days.length}`,
    )

  if (nights && Number(/\d+/.exec(nights)?.[0]) >= days.length + 1)
    warn('noches-dudosas', `${nights} en ${days.length} días`)

  const price = amount(visible(byClass(prices, 'price-value')[0]))
  const announced = amount(figures[1] ?? '')
  if (!price) warn('sin-precio', visible(byClass(prices, 'price-value')[0]))
  if (price && announced && price !== announced) warn('precios-distintos', `portada ${announced}, reserva ${price}`)
  const meta = byClass(prices, 'tour-meta').flatMap(elements).map(visible)
  const route = meta.at(-1)?.replace(/^(ruta|route|rota)\s*/i, '')

  const gallery = imagesOf(places)
  if (gallery.length > maxGallery)
    warn('imagenes-omitidas', `${gallery.length - maxGallery} de «${visible(elements(places)[0])}»`)
  const tips = advice(before, locale, links)
  const [name, role] = byClass(byId(page, section.advisor), 'ct-text-block').map(visible)
  const related = byId(page, section.related)
  const relatedText = byClass(related, 'ct-text-block').slice(0, 2).map(visible)
  const visited = byClass(details, 'ct-text-block').map(visible).filter(Boolean)
  const intro = convert(
    byClass(details, 'oxy-rich-text')
      .map(node => serialize(node))
      .join(''),
    links,
  )
  const lines = (values: string[]) => values.filter(Boolean).map(text => ({ text }))

  const [, included, excluded] = elements(includes)
  const cards = byClass(included, 'ct-image').map(icon =>
    byClass(icon.parentNode as Element, 'ct-text-block')
      .map(visible)
      .filter(Boolean)
      .join(': '),
  )
  const lead = byClass(included, 'ct-text-block').map(visible)[0]
  const [, not, ask] = elements(excluded)
  const items = byClass(questions, 'faq-item').map(item => ({
    question: visible(byClass(item, 'faq-question')[0]),
    answer: paragraphs(byClass(item, 'faq-answer')).join('\n'),
  }))

  const blocks: Block[] = [
    { blockType: 'hero', heading: visible(find(cover, ['h1'])[0]), image: imagesOf(cover)[0] },
    {
      blockType: 'tour-facts',
      days: days.length,
      nights: nights ? Number(/\d+/.exec(nights)?.[0] ?? 0) : undefined,
      priceFrom: price ?? announced,
      currency: 'USD',
      groupSize: group,
      maxAltitude: altitude,
      difficulty,
      route: route || undefined,
    },
    ...intro.blocks.map((block, index) =>
      block.blockType === 'rich-text' && !index ? { ...block, heading: visible(elements(details)[0]) } : block,
    ),
    { blockType: 'list', heading: visited[0], items: lines(visited.slice(1)) },
    { blockType: 'itinerary', days },
    {
      blockType: 'includes',
      text: lead,
      included: lines(cards),
      excluded: lines([...byClass(not, 'ct-text-block').map(visible), visible(ask)]),
    },
    ...(price
      ? [
          {
            blockType: 'pricing' as const,
            currency: 'USD',
            rows: [{ label: own.person, price, note: own.note }],
            button: { label: own.book, url: '#contact' },
          },
        ]
      : []),
    { blockType: 'gallery', heading: own.places, images: gallery.slice(0, maxGallery) },
    ...tips.blocks.map((block, index) =>
      block.blockType === 'rich-text' && !index ? { ...block, heading: own.before } : block,
    ),
    { blockType: 'faq', heading: own.faq, items },
    {
      blockType: 'contact',
      advisorName: name,
      advisorRole: role,
      advisorImage: imagesOf(byId(page, section.advisor))[0],
    },
    {
      blockType: 'page-cards',
      heading: visible(related && find(related, ['h2'])[0]),
      text: relatedText.map(text => text.replace(/\.$/, '')).join('. ') + '.',
      style: 'tours',
      layout: 'carousel',
      source: 'auto',
      autoFrom: 'related',
      autoLimit: 12,
    },
  ]

  // Lo que se lee en las secciones de contenido tiene que haber llegado, salvo «Día 01» y las etiquetas de los iconos.
  const labels = byClass(itinerary, 'ct-image').map(icon =>
    visible(byClass(icon.parentNode as Element, 'ct-text-block')[0]),
  )
  const original = [details, summary, itinerary, includes, before, questions]
    .flatMap(node => find(node, ['p', 'li']).concat(byClass(node, 'ct-text-block'), byClass(node, 'faq-question')))
    .map(visible)
  const arrived = JSON.stringify(blocks).replace(/\\n/g, ' ')
  const isLost = (text: string) =>
    !labels.includes(text) && !/^(d[ií]a|day)\s*\d+:?$/i.test(text) && wordsLost(text, arrived).length > 0
  const lost = [...new Set(original.filter(isLost))]
  if (lost.length) warn('texto-perdido', lost.join(' | ').slice(0, 1000))
  return { blocks, warnings: [...warnings, ...intro.warnings, ...tips.warnings] }
}
