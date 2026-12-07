'use client'

import { useStepNav } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useMemo } from 'react'
import { backTarget, locate, trail } from './tree'
import { useLocationKey, useNavigationRecord } from './NavigationProvider'

/** Título del documento que Payload calcula (`useAsTitle`) para su propia vista de edición. */
function payloadDocumentTitle(stepNav: { label?: unknown; url?: string }[], pathname: string, id: string) {
  const last = stepNav.at(-1)
  if (stepNav.length < 2 || !last || typeof last.label !== 'string' || last.label === id) return null
  return !last.url || last.url.replace(/\/+$/, '') === pathname.replace(/\/+$/, '') ? last.label : null
}

/** TER-43: flecha de regreso contextual y breadcrumbs derivados del árbol único.
 * Ambos usan la autoridad calculada en servidor (`visible`); un destino no
 * autorizado se muestra como texto. El regreso nunca usa el historial. */
export function ContextBar({ visible }: { visible: string[] }) {
  const location = useLocationKey()
  const pathname = usePathname()
  const record = useNavigationRecord()
  const { stepNav } = useStepNav()
  const visibleSet = useMemo(() => new Set(visible), [visible])
  const url = useMemo(() => new URL(location, 'http://illapa.invalid'), [location])
  const found = locate(url)
  let title: string | null = null
  if (found?.record && 'id' in found.record) {
    title = record?.location === location ? record.title
      : found.entry?.record === 'path' ? payloadDocumentTitle(stepNav as never, pathname, found.record.id) : null
  }
  const crumbs = trail(url, visibleSet, title)
  const back = backTarget(url, visibleSet)
  return <div className="illapa-context-bar" data-testid="context-bar">
    {back && <Link className="illapa-context-bar__back" href={back.href} prefetch={false} data-testid="context-back"
      aria-label={`Volver a ${back.title}`} title={`Volver a ${back.title}`}>
      <span aria-hidden="true">←</span><span className="illapa-context-bar__back-label">Volver</span>
    </Link>}
    <nav className="illapa-breadcrumbs" aria-label="Ruta de navegación">
      <ol>{crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1
        return <li key={index} aria-current={last ? 'page' : undefined}>
          {crumb.href && !last ? <Link href={crumb.href} prefetch={false}>{crumb.title}</Link> : <span>{crumb.title}</span>}
        </li>
      })}</ol>
    </nav>
  </div>
}
