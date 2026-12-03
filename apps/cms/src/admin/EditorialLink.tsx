'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function EditorialLink() {
  const pathname = usePathname()
  return <><Link className="nav__link" href="/admin/editorial" aria-current={pathname === '/admin/editorial' ? 'page' : undefined}>Espacio editorial</Link><Link className="nav__link" href="/admin/medios" aria-current={pathname === '/admin/medios' ? 'page' : undefined}>Medios editoriales</Link></>
}
