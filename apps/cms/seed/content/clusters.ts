import { commentsBlock } from './blog.ts'
import { guidesBlock, toursBlock } from './experiences.ts'
import type { ImageKey } from './images.ts'
import { tourHubs, tourHubUrl, type Cluster } from './sections.ts'
import type { Shared } from './shared.ts'
import { line as text, t, type Localize, type SeedPage, type T } from './types.ts'

/**
 * Grupo de temas de un lugar. Cada página responde a una intención distinta y no compite con las
 * demás: el destino explica el lugar, la guía pilar enseña a planificar la visita, sus artículos
 * resuelven una duda concreta y la selección de tours compara las opciones de compra.
 */
export type ClusterContent = {
  /** Clave del destino: es también el tema que une sus tours y sus guías. */
  place: Cluster
  guide: {
    image: ImageKey
    title: T
    excerpt: T
    heading: T
    intro: T
    /** Con cuatro o más, la web les pone un índice. */
    sections: { heading: T; body: T[] }[]
    questions: [question: T, answer: T][]
    closing: T
    closingImage: ImageKey
    /** Artículos del grupo. */
    articles: string[]
  }
  tours: {
    image: ImageKey
    title: T
    excerpt: T
    heading: T
    text: T
    question: T
    answer: T[]
    trips: T
    /** Tours elegidos a mano; sin ellos, todos los que pasan por el lugar. */
    pages?: string[]
    /** Comparación: tour, duración, para quién es y dificultad. */
    options: T[][]
    placesHeading: T
    places: string[]
    questions: [question: T, answer: T][]
  }
}

export const moderate = t('Moderate', 'Moderada', 'Moderada')
export const days = (count: number) => t(`${count} days`, `${count} días`, `${count} dias`)

const faq = (p: Localize, questions: [T, T][]) => ({
  blockType: 'faq' as const,
  heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
  items: questions.map(([question, answer]) => ({ question: p(question), answer: p(answer) })),
})

/** Guía pilar: vista completa del tema, con índice y enlaces a cada artículo del grupo. */
const guidePage = (p: Localize, { place, guide }: ClusterContent): SeedPage => ({
  key: `${place}-guide`,
  template: 'blog',
  category: 'blog',
  topics: [place],
  image: guide.image,
  // Las más recientes: encabezan el listado de la guía y las tarjetas relacionadas.
  publishedAt: '2026-12-28',
  title: p(guide.title),
  slug: place,
  excerpt: p(guide.excerpt),
  blocks: [
    { blockType: 'hero', image: guide.image, heading: p(guide.heading), buttons: [] },
    {
      blockType: 'rich-text',
      body: [
        p(guide.intro),
        ...guide.sections.flatMap(({ heading, body }) => [{ heading: p(heading) }, ...body.map(p)]),
      ],
    },
    faq(p, guide.questions),
    {
      blockType: 'cta',
      image: guide.closingImage,
      heading: p(guide.closing),
      button: { label: p(t('Compare tours', 'Comparar tours', 'Comparar passeios')), url: tourHubUrl(p, place) },
    },
    commentsBlock(p),
    {
      blockType: 'page-cards',
      style: 'posts',
      layout: 'carousel',
      heading: p(t('In this guide', 'En esta guía', 'Neste guia')),
      pages: guide.articles,
    },
    toursBlock(p),
  ],
})

/** Selección de tours: compara las opciones de compra. No repite las fichas ni explica el destino. */
const toursPage = (p: Localize, common: Shared, { place, tours }: ClusterContent): SeedPage => ({
  key: `${place}-tours`,
  template: 'tour-hub',
  // Su único tema es el lugar: de ahí salen solas las guías y, si no se eligen, los tours.
  topics: [place],
  image: tours.image,
  title: p(tours.title),
  slug: p(tourHubs[place]),
  excerpt: p(tours.excerpt),
  blocks: [
    {
      blockType: 'hero',
      image: tours.image,
      heading: p(tours.heading),
      text: p(tours.text),
      buttons: [{ label: p(t('Request a quote', 'Solicitar cotización', 'Solicitar cotação')), url: common.whatsapp }],
    },
    {
      blockType: 'rich-text',
      kicker: p(t('In short', 'En breve', 'Em resumo')),
      heading: p(tours.question),
      body: tours.answer.map(p),
    },
    {
      ...toursBlock(p),
      ...(tours.pages ? { source: 'manual', pages: tours.pages } : { autoLimit: 12 }),
      layout: 'grid',
      heading: p(tours.trips),
    },
    {
      blockType: 'table',
      heading: p(t('Compare the options', 'Compare las opciones', 'Compare as opções')),
      caption: p(tours.title),
      columns: [
        t('Tour', 'Tour', 'Passeio'),
        t('Length', 'Duración', 'Duração'),
        t('Best for', 'Ideal para', 'Ideal para'),
        t('Difficulty', 'Dificultad', 'Dificuldade'),
      ].map(item => text(p(item))),
      rows: tours.options.map(cells => ({ cells: cells.map(p).join('\n') })),
    },
    guidesBlock(p),
    {
      blockType: 'page-cards',
      style: 'posts',
      layout: 'grid',
      kicker: p(t('Destinations', 'Destinos', 'Destinos')),
      heading: p(tours.placesHeading),
      pages: tours.places,
    },
    faq(p, tours.questions),
  ],
})

export const clusterPages = (p: Localize, common: Shared, content: ClusterContent) => ({
  guide: guidePage(p, content),
  tours: toursPage(p, common, content),
})
