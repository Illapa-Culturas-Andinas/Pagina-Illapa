import type { Place, Review, ReviewsPage, ReviewsQuery } from './reviews.contract.js'

/**
 * De la respuesta de cada fuente a la forma común del contrato. Lo que llega es de un tercero:
 * se lee campo a campo, y una dirección solo pasa si es `https`, porque la web la usa en enlaces e imágenes.
 */
type Json = Record<string, unknown>

const object = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {}
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(object) : [])
const text = (value: unknown, max = 300) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
const date = (value: unknown) => {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}
const https = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 2000) return undefined
  try {
    return new URL(value).protocol === 'https:' ? value : undefined
  } catch {
    return undefined
  }
}
/** Sin las claves vacías: el contrato no admite `undefined`. */
const compact = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T
const reviewLength = 5000

/** Places API (New), `places.get`. Google entrega como máximo 5 reseñas, por relevancia. */
export function fromGoogle(raw: unknown, query: ReviewsQuery): ReviewsPage | null {
  const place = object(raw)
  const links = object(place.googleMapsLinks)
  const name = text(object(place.displayName).text)
  const url = https(links.placeUri) ?? https(place.googleMapsUri)
  if (!name || !url) return null
  const reviews = list(place.reviews).flatMap((item): Review[] => {
    const shown = object(item.text)
    const original = object(item.originalText)
    const author = object(item.authorAttribution)
    const id = text(item.name)
    const body = text(shown.text, reviewLength) ?? text(original.text, reviewLength)
    const rating = number(item.rating)
    const authorName = text(author.displayName)
    if (!id || !body || rating === undefined || !authorName) return []
    const visit = object(item.visitDate)
    const year = number(visit.year)
    const month = number(visit.month)
    return [
      compact({
        id,
        author: compact({ name: authorName, url: https(author.uri), image: https(author.photoUri) }),
        rating,
        text: body,
        translated:
          text(shown.languageCode) && text(original.languageCode)
            ? shown.languageCode !== original.languageCode
            : undefined,
        publishedAt: date(item.publishTime),
        relativeTime: text(item.relativePublishTimeDescription, 80),
        visited: year && month ? `${year}-${String(month).padStart(2, '0')}` : undefined,
        url: https(item.googleMapsUri),
        flagUrl: https(item.flagContentUri),
      }),
    ]
  })
  return {
    version: '1',
    source: 'google',
    order: 'relevance',
    place: compact<Place>({
      name,
      url,
      rating: number(place.rating),
      count: number(place.userRatingCount),
      reviewsUrl: https(links.reviewsUri),
      writeUrl: https(links.writeAReviewUri),
    }),
    reviews: reviews.slice(0, query.count),
  }
}

/** El texto en el idioma pedido; si no está, el original. */
function localized(value: unknown, language: string, max: number) {
  const entries = list(value)
  const entry =
    entries.find(item => item.language === language) ?? entries.find(item => item.primary === true) ?? entries[0]
  return entry
    ? { value: text(entry.value, max), translated: entry.primary === false }
    : { value: undefined, translated: false }
}

const tripTypes = ['business', 'couples', 'family', 'friends', 'solo'] as const

/**
 * Terra: la ficha (`/locations/{id}`) y sus reseñas (`/locations/{id}/reviews`), de la más reciente
 * a la más antigua. Se entregan todas las que devuelve, en su orden: sus condiciones no dejan elegir.
 */
export function fromTripadvisor(rawLocation: unknown, rawReviews: unknown, query: ReviewsQuery): ReviewsPage | null {
  const wrapped = object(rawLocation)
  const location = wrapped.urls || wrapped.names || wrapped.name ? wrapped : object(wrapped.data)
  const overall = object(object(location.traveler_ratings).overall)
  const links = object(object(location.urls).tripadvisor)
  const name = localized(location.names, query.language, 300).value ?? text(location.name)
  const url = https(links.main)
  if (!name || !url) return null
  const reviews = list(object(rawReviews).data).flatMap((item): Review[] => {
    const body = localized(item.text, query.language, reviewLength)
    const user = object(item.user)
    const rating = number(item.rating)
    const id = typeof item.id === 'number' || typeof item.id === 'string' ? String(item.id) : undefined
    const authorName = text(user.username)
    if (!id || !body.value || rating === undefined || !authorName) return []
    const reply = object(item.owner_response)
    const replyText = localized(reply.text, query.language, reviewLength).value
    const tripType = text(item.trip_type)?.toLowerCase() as (typeof tripTypes)[number] | undefined
    const subratings = list(item.subratings).flatMap(sub => {
      const subName = text(sub.type_name, 80)
      const subRating = number(sub.rating)
      return subName && subRating !== undefined
        ? [compact({ name: subName, rating: subRating, image: https(object(sub.icon_url).url) })]
        : []
    })
    return [
      compact({
        id,
        author: compact({ name: authorName, image: https(object(user.avatar_url).url), origin: text(user.geo, 120) }),
        rating,
        ratingImage: https(object(item.rating_icon_url).url),
        title: localized(item.title, query.language, 300).value,
        text: body.value,
        translated: body.translated || undefined,
        publishedAt: date(item.publish_ts),
        visited: /^\d{4}-\d{2}/.exec(text(item.travel_date) ?? '')?.[0],
        tripType: tripType && tripTypes.includes(tripType) ? tripType : undefined,
        url: https(item.url),
        subratings: subratings.length ? subratings.slice(0, 12) : undefined,
        reply: replyText ? compact({ text: replyText, publishedAt: date(reply.publish_date) }) : undefined,
      }),
    ]
  })
  return {
    version: '1',
    source: 'tripadvisor',
    order: 'recent',
    place: compact<Place>({
      name,
      url,
      rating: number(overall.rating),
      ratingImage: https(overall.icon_url),
      count: number(overall.count),
      reviewsUrl: url,
      writeUrl: https(links.write_review),
    }),
    reviews: reviews.slice(0, 10),
  }
}
