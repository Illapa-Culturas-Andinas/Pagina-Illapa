import Link from 'next/link'
import type { Payload } from 'payload'
import { cookies } from 'next/headers'
import { activeSiteCookie } from '../access/activeSite'
import { messagesFor } from './messages'

type Props = { payload: Payload; i18n?: { language?: string }; user?: { name?: string; role?: string; sites?: (number | { id: number })[] } | null }

/** Cabecera del inicio: en qué sitio se está trabajando y los dos accesos más usados. */
export async function Welcome({ payload, i18n, user }: Props) {
  if (!user) return null
  const text = messagesFor(i18n?.language)
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  const mine = (user.sites ?? []).map(site => typeof site === 'object' ? site.id : site)
  const id = user.role === 'admin' ? chosen : chosen && mine.includes(chosen) ? chosen : mine[0] ?? null
  const site = id ? await payload.findByID({ collection: 'sites', id, overrideAccess: true, depth: 0, disableErrors: true }) : null
  const count = (status: 'published' | 'draft') => site
    ? payload.count({ collection: 'pages', overrideAccess: true, where: { and: [{ site: { equals: site.id } }, { _status: { equals: status } }] } }).then(result => result.totalDocs) : 0
  const [published, drafts] = await Promise.all([count('published'), count('draft')])
  return <section className="illapa-welcome">
    <h1>{text.welcome}, {user.name ?? ''}</h1>
    {site ? <>
      <p>{text.dashboardLead} <strong>{site.name}</strong>: {published} {text.published}, {drafts} {text.drafts}.</p>
      <p className="illapa-welcome__actions">
        <Link className="btn btn--style-primary btn--size-medium" href="/admin/collections/pages/create">{text.newPage}</Link>
        <a className="btn btn--style-secondary btn--size-medium" href={site.url} target="_blank" rel="noopener noreferrer">{text.viewSite}</a>
      </p>
    </> : <p>{text.dashboardAll}</p>}
  </section>
}
