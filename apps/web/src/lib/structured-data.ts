import type { PublicPage, PublicSite } from '../../../../packages/contracts/content.ts'

/**
 * Datos estructurados (schema.org) de una página, a partir de sus componentes: migas de
 * pan siempre; viaje con precio en un tour; artículo en el blog; preguntas frecuentes si
 * las hay. Función pura: lo que no existe en el contenido no se inventa.
 */
type Thing = Record<string, unknown>

export function structuredData(page: PublicPage, site: PublicSite | null, absolute: (url: string) => string): Thing[] {
  const things: Thing[] = []
  const home = page.url.slice(0, page.url.length - page.path.length) + '/'
  const brand = site?.legalName ?? site?.name ?? new URL(home).hostname
  if (page.path !== '/') {
    const trail = [
      { name: brand, item: home },
      ...(page.category ? [{ name: page.category.title, item: home.slice(0, -1) + page.category.path }] : []),
      { name: page.title, item: page.url },
    ]
    things.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((entry, index) => ({ '@type': 'ListItem', position: index + 1, ...entry })),
    })
  }
  const image = page.image ? [absolute(page.image.url)] : undefined
  const facts = page.components.find(component => component.type === 'tour-facts')
  if (facts?.type === 'tour-facts') {
    const itinerary = page.components.find(component => component.type === 'itinerary')
    things.push({
      '@context': 'https://schema.org',
      '@type': 'TouristTrip',
      name: page.title,
      description: page.seo.description,
      url: page.url,
      image,
      ...(itinerary?.type === 'itinerary'
        ? {
            itinerary: {
              '@type': 'ItemList',
              itemListElement: itinerary.days.map((day, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: day.title,
              })),
            },
          }
        : {}),
      ...(facts.priceFrom
        ? {
            offers: {
              '@type': 'Offer',
              price: facts.priceFrom,
              priceCurrency: facts.currency,
              url: page.url,
              availability: 'https://schema.org/InStock',
            },
          }
        : {}),
      provider: { '@type': 'TravelAgency', name: brand, url: home },
    })
  }
  if (page.template === 'blog') {
    things.push({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: page.title,
      description: page.seo.description,
      image,
      datePublished: page.publishedAt,
      mainEntityOfPage: page.url,
      author: { '@type': 'Organization', name: brand },
      publisher: { '@type': 'Organization', name: brand },
    })
  }
  const questions = page.components.flatMap(component => (component.type === 'faq' ? component.items : []))
  if (questions.length) {
    things.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: questions.map(item => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    })
  }
  return things
}

/** JSON seguro dentro de una etiqueta <script>. */
export const jsonLd = (thing: Thing) => JSON.stringify(thing).replace(/</g, '\\u003c')
