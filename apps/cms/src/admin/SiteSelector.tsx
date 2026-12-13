'use client'
import { useAuth, useTranslation } from '@payloadcms/ui'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { activeSiteCookie, cookieSite } from '../access/activeSite'
import { messagesFor } from './messages'

type Site = { id: number; name: string; locale: 'en' | 'es' | 'pt' }

/**
 * Selector del sitio activo, junto al perfil. Al elegir un sitio, los listados muestran
 * solo su contenido y el panel cambia al idioma de ese sitio, para que cada equipo
 * trabaje siempre en el idioma de su mercado.
 */
export function SiteSelector() {
  const { user } = useAuth()
  const { i18n, switchLanguage } = useTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const [sites, setSites] = useState<Site[]>([])
  const [active, setActive] = useState<number | null>(null)
  const text = messagesFor(i18n.language)
  const isAdmin = (user as { role?: string } | null)?.role === 'admin'

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch('/api/sites?depth=0&limit=50&sort=name&select[name]=true&select[locale]=true', { credentials: 'include' })
      .then(response => response.ok ? response.json() : { docs: [] })
      .then(({ docs }: { docs: Site[] }) => {
        if (cancelled) return
        setSites(docs)
        const chosen = cookieSite(document.cookie)
        // El editor siempre trabaja en uno de sus sitios; el administrador puede verlos todos.
        const current = docs.find(site => site.id === chosen) ?? (isAdmin ? null : docs[0] ?? null)
        setActive(current?.id ?? null)
        if (current && current.id !== chosen) writeCookie(current.id)
        if (current && current.locale !== i18n.language) void switchLanguage?.(current.locale)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps -- se carga una vez por sesión

  if (!user || !sites.length) return null

  async function choose(value: string) {
    const site = sites.find(item => String(item.id) === value) ?? null
    writeCookie(site?.id ?? null)
    setActive(site?.id ?? null)
    if (site && site.locale !== i18n.language) await switchLanguage?.(site.locale)
    // Un documento abierto pertenece al sitio anterior: se vuelve a su listado.
    const document = /^(\/admin\/collections\/(?:pages|categories))\/.+/.exec(pathname ?? '')
    if (document) router.push(document[1])
    router.refresh()
  }

  return <label className="illapa-site">
    <span>{text.activeSite}</span>
    <select value={active ?? ''} onChange={event => void choose(event.target.value)}>
      {isAdmin && <option value="">{text.allSites}</option>}
      {sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
    </select>
  </label>
}

function writeCookie(id: number | null) {
  document.cookie = id === null
    ? `${activeSiteCookie}=; Path=/; Max-Age=0; SameSite=Lax`
    : `${activeSiteCookie}=${id}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`
}
