import type { PublicPage, PublicSite } from '@platform/contracts/content'
import { kindOf } from '../components/page/layout.ts'

/**
 * Datos estructurados (schema.org) de una página, deducidos de su contenido. Es lo que leen
 * los buscadores y los asistentes de IA para entender qué es cada página sin interpretarla:
 *   - la organización, en la portada;
 *   - las migas de pan, en todas las demás;
 *   - el viaje con su precio, en un tour;
 *   - el artículo con su autor y sus fechas, en guías, cultura y festividades;
 *   - el lugar, en un atractivo o un destino;
 *   - la lista de páginas, en un listado;
 *   - las preguntas frecuentes, si las hay.
 * Función pura: lo que no existe en el contenido no se inventa.
 */
type Thing = Record<string, unknown>
const context = 'https://schema.org'

/** Tipo de lugar de las plantillas que describen un sitio físico. */
const places: Record<string, string> = { attraction: 'TouristAttraction', destination: 'TouristDestination' }

/**
 * La agencia, con lo que la identifica. Cada mercado tiene su dominio: `sameAs` enlaza los de los demás
 * y las redes, para que buscadores y asistentes entiendan que todos son la misma empresa.
 */
function organization(site: PublicSite | null, brand: string, home: string, absolute: (url: string) => string): Thing {
  const otherMarkets = (site?.markets ?? []).filter(market => market.siteId !== site?.siteId).map(market => market.url)
  const sameAs = [...new Set([...otherMarkets, ...(site?.social ?? []).map(item => item.url)])]
  return {
    '@type': 'TravelAgency',
    '@id': `${home}#organization`,
    name: brand,
    url: home,
    ...(site?.legalName ? { legalName: site.legalName } : {}),
    ...(site?.taxId ? { taxID: site.taxId } : {}),
    ...(site?.logo ? { logo: absolute(site.logo.url) } : {}),
    ...(site?.contact.email ? { email: site.contact.email } : {}),
    ...(site?.contact.phone ? { telephone: site.contact.phone } : {}),
    ...(site?.contact.address ? { address: site.contact.address } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  }
}

export function structuredData(page: PublicPage, site: PublicSite | null, absolute: (url: string) => string): Thing[] {
  const things: Thing[] = []
  const canonical = page.url.split('?')[0]
  const home = canonical.slice(0, canonical.length - page.path.length) + '/'
  const brand = site?.legalName ?? site?.name ?? new URL(home).hostname
  const publisher = { '@id': `${home}#organization` }
  // Fuera de la portada, la misma agencia con lo justo para reconocerla sin leer otra página.
  const agency = { '@type': 'TravelAgency', ...publisher, name: brand, url: home }
  const image = page.image ? [absolute(page.image.url)] : undefined
  const kind = kindOf(page.template)

  if (page.path === '/') {
    things.push({ '@context': context, ...organization(site, brand, home, absolute) })
    things.push({
      '@context': context,
      '@type': 'WebSite',
      name: brand,
      url: home,
      inLanguage: site?.locale,
      publisher,
    })
  } else {
    const trail = [
      { name: brand, item: home },
      ...(page.category && page.category.path !== page.path
        ? [{ name: page.category.title, item: home.slice(0, -1) + page.category.path }]
        : []),
      { name: page.title, item: canonical },
    ]
    things.push({
      '@context': context,
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((entry, index) => ({ '@type': 'ListItem', position: index + 1, ...entry })),
    })
  }

  const facts = page.components.find(component => component.type === 'tour-facts')
  if (facts?.type === 'tour-facts') {
    const itinerary = page.components.find(component => component.type === 'itinerary')
    things.push({
      '@context': context,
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
      provider: agency,
    })
  }

  const place = page.template ? places[page.template] : undefined
  if (place) {
    const map = page.components.find(component => component.type === 'map')
    things.push({
      '@context': context,
      '@type': place,
      name: page.title,
      description: page.seo.description,
      url: page.url,
      image,
      ...(map?.type === 'map'
        ? { geo: { '@type': 'GeoCoordinates', latitude: map.latitude, longitude: map.longitude } }
        : {}),
    })
  }

  if (kind === 'article') {
    things.push({
      '@context': context,
      '@type': 'Article',
      headline: page.title,
      description: page.seo.description,
      image,
      inLanguage: site?.locale,
      datePublished: page.publishedAt,
      dateModified: page.reviewedAt ?? page.updatedAt ?? page.publishedAt,
      mainEntityOfPage: page.url,
      // Con autor declarado, firma una persona; si no, la organización.
      author: page.author
        ? { '@type': 'Person', name: page.author.name, ...(page.author.role ? { jobTitle: page.author.role } : {}) }
        : { ...agency, '@type': 'Organization' },
      publisher: { ...agency, '@type': 'Organization' },
    })
  }

  if (kind === 'listing') {
    const cards = page.components.flatMap(component => (component.type === 'page-cards' ? component.items : []))
    if (cards.length) {
      things.push({
        '@context': context,
        '@type': 'ItemList',
        name: page.title,
        itemListElement: cards.map((card, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: card.title,
          url: home.slice(0, -1) + card.path,
        })),
      })
    }
  }

  const questions = page.components.flatMap(component => (component.type === 'faq' ? component.items : []))
  if (questions.length) {
    things.push({
      '@context': context,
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
