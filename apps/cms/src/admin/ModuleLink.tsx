'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

/** A primary navigation entry; `match` is a path prefix or a query fragment. */
export function ModuleLink({ href, match, children }: { href: string; match: string; children: ReactNode }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const current = match.startsWith('/') ? pathname.startsWith(match) || match === '/admin/personas' &&
    ['users', 'authorization-roles', 'site-memberships', 'global-grants'].some(slug => pathname.startsWith('/admin/collections/' + slug)) : pathname === '/admin/editorial' && `modulo=${params.get('modulo') ?? 'paginas'}` === match
  return <Link className="nav__link illapa-modules__link" href={href} aria-current={current ? 'page' : undefined}>{children}</Link>
}
