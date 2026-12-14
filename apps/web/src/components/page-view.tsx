import type { PublicPage, PublicSite } from '../../../../packages/contracts/content.ts'
import { longDate, messagesFor } from '../lib/messages'
import { href, type Market } from '../lib/sites'
import { Blocks } from './blocks'

/** Una página del CMS: migas y fecha según su plantilla, y sus componentes en el orden recibido. */
export function PageView({ page, site, market }: { page: PublicPage; site: PublicSite | null; market: Market }) {
  const text = messagesFor(market.locale)
  const startsWithHero = page.components[0]?.type === 'hero'
  return <article className={`page page--${page.template ?? 'free'}`}>
    {page.path !== '/' && <nav className="crumbs wrap" aria-label={text.breadcrumb}><ol>
      <li><a href={href(market, '/')}>{text.home}</a></li>
      {page.category && <li><a href={href(market, page.category.path)}>{page.category.title}</a></li>}
      <li aria-current="page">{page.title}</li>
    </ol></nav>}
    {!startsWithHero && <header className="page__header wrap"><h1>{page.title}</h1>{page.excerpt && <p>{page.excerpt}</p>}</header>}
    <Blocks components={page.components} context={{ market, text, listing: page.template === 'category', apiUrl: process.env.API_PUBLIC_URL?.replace(/\/+$/, '') || undefined,
      site: { whatsapp: site?.contact.whatsapp, email: site?.contact.email } }} />
    {page.components.length === 0 && <p className="wrap page__empty">{text.empty}</p>}
    {(page.category || page.publishedAt) && page.path !== '/' && <footer className="page__meta wrap">
      {page.category && <a href={href(market, page.category.path)}>{page.category.title}</a>}
      {page.template === 'blog' && page.publishedAt && <time dateTime={page.publishedAt}>{longDate(page.publishedAt, market.locale)}</time>}
    </footer>}
  </article>
}

