import Link from 'next/link'
import type { Payload } from 'payload'
import { cookies } from 'next/headers'
import { activeSiteCookie } from '../../shared/activeSite'
import { messagesFor } from '../shared/messages'

type Props = {
  payload: Payload
  i18n?: { language?: string }
  user?: { name?: string; role?: string; sites?: (number | { id: number })[] } | null
}

/** Inicio: en qué sitio se trabaja, qué hay pendiente y los accesos más usados. */
export async function Welcome({ payload, i18n, user }: Props) {
  if (!user) return null
  const language = i18n?.language ?? 'es',
    text = messagesFor(language)
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  const mine = (user.sites ?? []).map(site => (typeof site === 'object' ? site.id : site))
  const id = user.role === 'admin' ? chosen : chosen && mine.includes(chosen) ? chosen : (mine[0] ?? null)
  const site = id
    ? await payload.findByID({ collection: 'sites', id, overrideAccess: true, depth: 0, disableErrors: true })
    : null
  if (!site)
    return (
      <section className="cms-welcome">
        <h1>
          {text.welcome}, {user.name ?? ''}
        </h1>
        <p>{text.dashboardAll}</p>
      </section>
    )

  const inSite = { site: { equals: site.id } }
  const [published, drafts, recent, templates, review] = await Promise.all([
    payload.count({
      collection: 'pages',
      overrideAccess: true,
      where: { and: [inSite, { _status: { equals: 'published' } }] },
    }),
    payload.find({
      collection: 'pages',
      overrideAccess: true,
      draft: true,
      depth: 0,
      limit: 5,
      sort: '-updatedAt',
      select: { title: true, updatedAt: true },
      where: { and: [inSite, { _status: { equals: 'draft' } }, { title: { exists: true } }] },
    }),
    payload.find({
      collection: 'pages',
      overrideAccess: true,
      draft: true,
      depth: 0,
      limit: 5,
      sort: '-updatedAt',
      select: { title: true, updatedAt: true, _status: true },
      where: inSite,
    }),
    payload.find({
      collection: 'templates',
      overrideAccess: true,
      depth: 0,
      limit: 12,
      sort: 'name',
      select: { name: true },
    }),
    // Páginas que un editor dejó listas para que un administrador las publique.
    payload.find({
      collection: 'pages',
      overrideAccess: true,
      draft: true,
      depth: 0,
      limit: 8,
      sort: '-updatedAt',
      select: { title: true, updatedAt: true },
      where: { and: [inSite, { reviewRequested: { equals: true } }, { _status: { equals: 'draft' } }] },
    }),
  ])
  const counts = await Promise.all(
    templates.docs.map(template =>
      payload
        .count({
          collection: 'pages',
          overrideAccess: true,
          where: { and: [inSite, { template: { equals: template.id } }] },
        })
        .then(result => result.totalDocs),
    ),
  )
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  const row = (page: { id: number; title?: string | null; updatedAt: string }) => (
    <li key={page.id}>
      <Link prefetch={false} href={`/admin/collections/pages/${page.id}`}>
        {page.title || '—'}
      </Link>
      <time dateTime={page.updatedAt}>{date.format(new Date(page.updatedAt))}</time>
    </li>
  )

  return (
    <section className="cms-welcome">
      <h1>
        {text.welcome}, {user.name ?? ''}
      </h1>
      <p>
        {text.dashboardLead} <strong>{site.name}</strong>: {published.totalDocs} {text.published}, {drafts.totalDocs}{' '}
        {text.drafts}.
      </p>
      <p className="cms-welcome__actions">
        <Link className="btn btn--style-primary btn--size-medium" href="/admin/collections/pages/create">
          {text.newPage}
        </Link>
        <a
          className="btn btn--style-secondary btn--size-medium"
          href={site.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {text.viewSite}
        </a>
      </p>
      <div className="cms-welcome__grid">
        {review.docs.length > 0 && (
          <div className="cms-welcome__review">
            <h2>{text.pendingReview}</h2>
            <ul>{review.docs.map(row)}</ul>
          </div>
        )}
        <div>
          <h2>{text.recentPages}</h2>
          {recent.docs.length ? <ul>{recent.docs.map(row)}</ul> : <p>{text.nothingYet}</p>}
        </div>
        <div>
          <h2>{text.pendingDrafts}</h2>
          {drafts.docs.length ? <ul>{drafts.docs.map(row)}</ul> : <p>{text.noDrafts}</p>}
        </div>
        <div>
          <h2>{text.byTemplate}</h2>
          <ul>
            {templates.docs.map((template, index) => (
              <li key={template.id}>
                <Link prefetch={false} href={`/admin/collections/pages?where[template][equals]=${template.id}`}>
                  {template.name}
                </Link>
                <span>
                  {counts[index]} {counts[index] === 1 ? text.pageOne : text.pagesTotal}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
