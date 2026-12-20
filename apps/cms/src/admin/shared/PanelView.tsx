import { DefaultTemplate } from '@payloadcms/next/templates'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { ReactNode } from 'react'
import { isAdmin } from '../../shared/access'
import { activeSiteCookie } from '../../shared/activeSite'
import { messagesFor } from './messages'

/** Sesión de una vista propia del panel: sin ella se va al inicio de sesión. */
export function panelSession(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  if (!req.user) redirect('/admin/login')
  const language = req.i18n.language
  return { req, language, text: messagesFor(language), isAdmin: isAdmin(req.user as Parameters<typeof isAdmin>[0]) }
}

/** El sitio activo en la cabecera, solo para administradores; `null` si no eligió ninguno. */
export async function activeAdminSite(props: AdminViewServerProps) {
  const { req, isAdmin } = panelSession(props)
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  if (!isAdmin || !chosen) return null
  return req.payload.findByID({ collection: 'sites', id: chosen, overrideAccess: true, depth: 0, disableErrors: true })
}

/** Fecha y hora breves en el idioma del panel. */
export const panelDate = (language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })

/** Una vista propia dentro del marco del panel (navegación, cabecera y márgenes). */
export function PanelView({
  view,
  className,
  children,
}: {
  view: AdminViewServerProps
  className: string
  children: ReactNode
}) {
  const { initPageResult, params, searchParams } = view
  const { req, permissions, visibleEntities, locale } = initPageResult
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <div className={`${className} gutter--left gutter--right`}>{children}</div>
    </DefaultTemplate>
  )
}

/** Estado de una lista traída de la API: aviso si no procede mostrarla, o la lista. */
export function RemoteList<Item>({
  items,
  allowed,
  text,
  children,
}: {
  items: Item[] | 'off' | 'error'
  allowed: boolean
  text: { denied: string; off: string; error: string; empty: string }
  children: (items: Item[]) => ReactNode
}) {
  if (!allowed) return <p>{text.denied}</p>
  if (items === 'off') return <p>{text.off}</p>
  if (items === 'error') return <p role="alert">{text.error}</p>
  if (!items.length) return <p>{text.empty}</p>
  return <ul className="cms-inquiries__list">{children(items)}</ul>
}

/** Enlace de una vista propia en la navegación del panel. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="nav__link cms-nav-link" href={href}>
      {children}
    </Link>
  )
}
