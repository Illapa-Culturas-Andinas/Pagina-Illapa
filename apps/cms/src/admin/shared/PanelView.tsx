import type { PlatformApi } from '@platform/contracts/client'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { SetStepNav } from '@payloadcms/ui'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { ReactNode } from 'react'
import { type Account, isAdmin, managesPeople } from '../../shared/access'
import { activeSiteCookie } from '../../shared/activeSite'
import { apiPublicUrl, listFromApi, panelApi } from '../../shared/platform'
import { messagesFor } from './messages'

/** Sesión de una vista propia del panel: sin ella se va al inicio de sesión. */
export function panelSession(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  if (!req.user) redirect('/admin/login')
  const language = req.i18n.language
  const user = req.user as Account
  return { req, language, text: messagesFor(language), isAdmin: isAdmin(user), managesPeople: managesPeople(user) }
}

/** El sitio activo en la cabecera, solo para administradores; `null` si no eligió ninguno. */
export async function activeAdminSite(props: AdminViewServerProps) {
  const { req, isAdmin } = panelSession(props)
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  if (!isAdmin || !chosen) return null
  return req.payload.findByID({ collection: 'sites', id: chosen, overrideAccess: true, depth: 0, disableErrors: true })
}

/**
 * Lo que necesita una vista que lista un registro de la API (consultas, reclamaciones): la sesión,
 * el sitio activo, la dirección de la API para los botones y la lista, que solo se pide para quien
 * `allowed` deja pasar (por defecto, los administradores). `apiUrl` existe siempre que haya elementos que mostrar.
 */
export async function adminRecords<Item>(
  props: AdminViewServerProps,
  read: (api: PlatformApi, signal: AbortSignal, siteId?: string) => Promise<{ data?: { items: Item[] } }>,
  allowed?: (user: unknown) => boolean,
) {
  const session = panelSession(props)
  const site = await activeAdminSite(props)
  const apiUrl = apiPublicUrl() ?? ''
  const items =
    (allowed?.(session.req.user) ?? session.isAdmin)
      ? await listFromApi(apiUrl ? panelApi(session.req.user!) : null, (api, signal) => read(api, signal, site?.siteId))
      : []
  return { ...session, site, apiUrl, items }
}

/** Fecha y hora breves en el idioma del panel. */
export const panelDate = (language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })

/** Una vista propia dentro del marco del panel (navegación, cabecera y márgenes). */
export function PanelView({
  view,
  className,
  title,
  children,
}: {
  view: AdminViewServerProps
  className: string
  /** Encabezado de la vista y su lugar en la ruta de navegación. */
  title: string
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
      req={req}
      searchParams={searchParams}
      user={req.user ?? undefined}
      // Sin las acciones, la cabecera pierde el selector de sitio.
      viewActions={req.payload.config.admin.components?.actions}
      visibleEntities={visibleEntities}
    >
      <SetStepNav nav={[{ label: title }]} />
      <div className={`${className} gutter--left gutter--right`}>
        <h1>{title}</h1>
        {children}
      </div>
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
