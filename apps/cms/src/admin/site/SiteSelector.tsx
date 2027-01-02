'use client'
import { useAuth, useTranslation } from '@payloadcms/ui'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { cookieSite } from '../../shared/activeSite'
import { messagesFor } from '../shared/messages'
import { rememberSite } from '../shared/siteCookie'
import { useChooseSite, type SiteOption } from './useChooseSite'

/**
 * Selector del sitio activo, junto al perfil. Al elegir un sitio, los listados muestran
 * solo su contenido y el panel cambia al idioma de ese sitio, para que cada equipo
 * trabaje siempre en el idioma de su mercado.
 */
export function SiteSelector() {
  const { user } = useAuth()
  const { i18n, switchLanguage } = useTranslation()
  const chooseSite = useChooseSite()
  const router = useRouter()
  const pathname = usePathname()
  const [sites, setSites] = useState<SiteOption[]>([])
  const [active, setActive] = useState<number | null>(null)
  const text = messagesFor(i18n.language)
  const isAdmin = (user as { role?: string } | null)?.role === 'admin'

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch('/api/sites?depth=0&limit=50&sort=name&select[name]=true&select[locale]=true', { credentials: 'include' })
      .then(response => (response.ok ? response.json() : { docs: [] }))
      .then(({ docs }: { docs: SiteOption[] }) => {
        if (cancelled) return
        setSites(docs)
        const chosen = cookieSite(document.cookie)
        // El editor siempre trabaja en uno de sus sitios; el administrador lo elige en Inicio.
        const current = docs.find(site => site.id === chosen) ?? (isAdmin ? null : (docs[0] ?? null))
        setActive(current?.id ?? null)
        if (current && current.id !== chosen) rememberSite(current.id)
        if (current && current.locale !== i18n.language) void switchLanguage?.(current.locale)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps -- se carga una vez por sesión

  if (!user || !sites.length) return null

  async function choose(value: string) {
    const site = sites.find(item => String(item.id) === value)
    if (!site) return
    setActive(site.id)
    await chooseSite(site)
    // Un documento abierto pertenece al sitio anterior: se vuelve a su listado. La ficha del sitio
    // («Menú, pie y contacto») pasa a la del sitio elegido.
    const [, list, collection] =
      /^(\/admin\/collections\/(pages|categories|redirects|sites))\/.+/.exec(pathname ?? '') ?? []
    if (list) router.push(collection === 'sites' ? `${list}/${site.id}` : list)
    router.refresh()
  }

  return (
    <label className="cms-site">
      <span>{text.activeSite}</span>
      <select value={active ?? ''} onChange={event => void choose(event.target.value)}>
        {/* Solo mientras el administrador no ha elegido: no se puede volver a «ninguno». */}
        {active === null && (
          <option value="" disabled>
            {text.pickSite}
          </option>
        )}
        {sites.map(site => (
          <option key={site.id} value={site.id}>
            {site.name}
          </option>
        ))}
      </select>
    </label>
  )
}
