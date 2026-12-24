import Link from 'next/link'
import type { PublicPage } from '@platform/contracts/content'
import type { Messages } from '../../lib/messages'

/** Migas de pan: el camino desde la portada del sitio hasta esta página. */
export function Breadcrumbs({ page, text }: { page: Pick<PublicPage, 'path' | 'title' | 'category'>; text: Messages }) {
  if (page.path === '/') return null
  return (
    <nav className="crumbs" aria-label={text.breadcrumb}>
      <ol>
        <li>
          <Link href="/" prefetch={false}>
            {text.home}
          </Link>
        </li>
        {page.category && (
          <li>
            <a href={page.category.path}>{page.category.title}</a>
          </li>
        )}
        <li aria-current="page">{page.title}</li>
      </ol>
    </nav>
  )
}
