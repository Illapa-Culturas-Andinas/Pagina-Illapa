'use client'
// Las imágenes de las reseñas se cargan tal cual de su fuente: optimizarlas con next/image sería copiarlas.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from 'react'
import { platformApi, type Review, type ReviewsPage } from '@platform/contracts/client'
import type { SiteLocale, Titled } from '@platform/contracts/content'
import type { Messages } from '../../../lib/messages'
import { Section } from '../../ui/section'
import './reviews.css'

const brands = { google: 'Google Maps', tripadvisor: 'Tripadvisor' } as const

/** La valoración: el icono de la fuente si lo entrega (Tripadvisor lo exige); si no, estrellas. */
function Rating({ value, image, text }: { value: number; image?: string; text: Messages }) {
  const label = `${value} ${text.rating}`
  if (image) return <img className="reviews__rating-image" src={image} alt={label} referrerPolicy="no-referrer" />
  const full = Math.round(value)
  return (
    <span className="reviews__stars" role="img" aria-label={label}>
      {'★'.repeat(full)}
      <span aria-hidden="true">{'★'.repeat(5 - full)}</span>
    </span>
  )
}

const tripTypes = (text: Messages) => ({
  business: text.reviewTripBusiness,
  couples: text.reviewTripCouples,
  family: text.reviewTripFamily,
  friends: text.reviewTripFriends,
  solo: text.reviewTripSolo,
})

const outside = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const

function ReviewCard({
  review,
  brand,
  locale,
  text,
}: {
  review: Review
  brand: string
  locale: SiteLocale
  text: Messages
}) {
  const { author } = review
  const when =
    review.relativeTime ??
    (review.publishedAt
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(review.publishedAt))
      : undefined)
  const visited = review.visited
    ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
        new Date(`${review.visited}-01T00:00:00Z`),
      )
    : undefined
  const name = author.url ? (
    <a href={author.url} {...outside}>
      {author.name}
    </a>
  ) : (
    author.name
  )
  return (
    <li className="reviews__item">
      <p className="reviews__author">
        {author.image && (
          <img src={author.image} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" />
        )}
        <span>
          <strong>{name}</strong>
          {author.origin && <span>{author.origin}</span>}
        </span>
      </p>
      <p className="reviews__meta">
        <Rating value={review.rating} image={review.ratingImage} text={text} />
        {when && <span>{when}</span>}
        {visited && (
          <span>
            {text.reviewVisited} {visited}
            {review.tripType && ` · ${tripTypes(text)[review.tripType]}`}
          </span>
        )}
      </p>
      {review.title && <p className="reviews__title">{review.title}</p>}
      <blockquote>{review.text}</blockquote>
      {review.subratings && (
        <ul className="reviews__subratings">
          {review.subratings.map(sub => (
            <li key={sub.name}>
              {sub.name} <Rating value={sub.rating} image={sub.image} text={text} />
            </li>
          ))}
        </ul>
      )}
      {review.reply && (
        <p className="reviews__reply">
          <strong>{text.reviewReply}</strong> {review.reply.text}
        </p>
      )}
      <p className="reviews__links">
        {review.translated && (
          <span>
            {text.reviewTranslated} <span translate="no">{brand}</span>
          </span>
        )}
        {review.url && (
          <a href={review.url} {...outside}>
            {text.reviewRead} <span translate="no">{brand}</span>
          </a>
        )}
        {review.flagUrl && (
          <a href={review.flagUrl} {...outside}>
            {text.reviewFlag}
          </a>
        )}
      </p>
    </li>
  )
}

/**
 * Recuadro de reseñas de una fuente, con la atribución que esta exige: su marca, el enlace a la
 * ficha, cómo están ordenadas, el autor de cada una y el enlace a su original. No guarda nada y,
 * si la API no responde, no se muestra.
 */
export function ReviewsPanel({
  apiUrl,
  source,
  place,
  count,
  locale,
  title,
  lead,
  align,
  text,
}: {
  apiUrl: string
  source: ReviewsPage['source']
  place: string
  count: number
  locale: SiteLocale
  title: Titled
  lead?: string
  align: 'center' | 'start'
  text: Messages
}) {
  const waiting = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<ReviewsPage | null | undefined>(undefined)

  useEffect(() => {
    const element = waiting.current
    if (!element) return
    const abort = new AbortController()
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        observer.disconnect()
        platformApi(apiUrl)
          .GET('/v1/reviews', {
            params: { query: { source, place, language: locale, count }, header: { Origin: location.origin } },
            signal: abort.signal,
          })
          .then(({ data }) => setPage(data ?? null))
          .catch(() => {
            if (!abort.signal.aborted) setPage(null)
          })
      },
      { rootMargin: '300px' },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
      abort.abort()
    }
  }, [apiUrl, source, place, count, locale])

  if (page === null) return null
  const brand = brands[source]
  return (
    <Section name="reviews" title={title} lead={lead} align={align}>
      {!page ? (
        <div ref={waiting} className="reviews reviews--waiting" aria-busy="true">
          <p>{text.reviewsLoading}</p>
        </div>
      ) : (
        <div className={`reviews reviews--${source}`}>
          <header className="reviews__header">
            <p className="reviews__brand" translate="no">
              {brand}
            </p>
            <p className="reviews__place">
              <a href={page.place.url} {...outside}>
                {page.place.name}
              </a>
            </p>
            {page.place.rating !== undefined && (
              <p className="reviews__summary">
                <strong>{page.place.rating.toLocaleString(locale, { maximumFractionDigits: 1 })}</strong>
                <Rating value={page.place.rating} image={page.place.ratingImage} text={text} />
                {page.place.count !== undefined && (
                  <a href={page.place.reviewsUrl ?? page.place.url} {...outside}>
                    {page.place.count.toLocaleString(locale)} {text.reviewsCount}
                  </a>
                )}
              </p>
            )}
            <p className="reviews__order">
              {page.order === 'relevance' ? text.reviewsRelevant : text.reviewsRecent}{' '}
              <span translate="no">{brand}</span>.
            </p>
          </header>
          <ul className="reviews__list">
            {page.reviews.map(review => (
              <ReviewCard key={review.id} review={review} brand={brand} locale={locale} text={text} />
            ))}
          </ul>
          <footer className="reviews__footer">
            <a href={page.place.reviewsUrl ?? page.place.url} {...outside}>
              {text.reviewsMore} <span translate="no">{brand}</span>
            </a>
            {page.place.writeUrl && (
              <a className="reviews__write" href={page.place.writeUrl} {...outside}>
                {text.reviewsWrite}
              </a>
            )}
            {source === 'google' && <p>{text.reviewsUnverified}</p>}
          </footer>
        </div>
      )}
    </Section>
  )
}
