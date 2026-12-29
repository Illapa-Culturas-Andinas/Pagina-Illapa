import Link from 'next/link'
import type { Messages } from '../../lib/messages'
import { hrefOf } from '../../lib/site'
import type { Crumb } from '../../lib/trail'

type Props = { page: { path: string; title: string; trail: Crumb[] }; text: Messages }

/** Migas de pan: el camino desde la portada del sitio hasta esta página. */
export function Breadcrumbs({ page, text }: Props) {
  if (page.path === '/') return null
  return (
    <nav className="crumbs" aria-label={text.breadcrumb}>
      <ol>
        <li>
          <Link href="/" prefetch={false}>
            {text.home}
          </Link>
        </li>
        {page.trail.map(crumb => (
          <li key={crumb.path}>
            <a href={hrefOf(crumb.path)}>{crumb.title}</a>
          </li>
        ))}
        <li aria-current="page">{page.title}</li>
      </ol>
    </nav>
  )
}
