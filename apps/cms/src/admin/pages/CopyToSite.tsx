'use client'
import { useDocumentInfo, useTranslation } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { messagesFor } from '../shared/messages'
import { rememberSite } from '../shared/siteCookie'

type Site = { id: number; name: string; locale: 'en' | 'es' | 'pt' }

/** Copia la página a otro sitio como borrador para traducirla, y lleva al editor a esa copia. */
export function CopyToSite() {
  const { id, data } = useDocumentInfo()
  const { i18n, switchLanguage } = useTranslation()
  const router = useRouter()
  const [sites, setSites] = useState<Site[]>([])
  const [target, setTarget] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})
  const text = messagesFor(i18n.language)
  const own =
    data?.site && typeof data.site === 'object' ? (data.site as { id: number }).id : (data?.site as number | undefined)

  useEffect(() => {
    if (!id) return
    fetch('/api/sites?depth=0&limit=50&sort=name&select[name]=true&select[locale]=true', { credentials: 'include' })
      .then(response => (response.ok ? response.json() : { docs: [] }))
      .then(({ docs }: { docs: Site[] }) => setSites(docs))
      .catch(() => {})
  }, [id])

  const others = sites.filter(site => site.id !== own)
  if (!id || !others.length) return null

  async function copy() {
    const site = others.find(item => String(item.id) === target)
    if (!site) return
    setState({ busy: true })
    const response = await fetch(`/api/pages/${id}/copy`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site: site.id }),
    })
    const body = (await response.json().catch(() => null)) as { id?: number; errors?: { message: string }[] } | null
    if (!response.ok || !body?.id) return setState({ error: body?.errors?.[0]?.message ?? text.copyFailed })
    // Se pasa a trabajar en el sitio de la copia, en su idioma.
    rememberSite(site.id)
    if (site.locale !== i18n.language) await switchLanguage?.(site.locale)
    router.push(`/admin/collections/pages/${body.id}`)
  }

  return (
    <div className="cms-copy">
      <label htmlFor="cms-copy-site">{text.copyTitle}</label>
      <p>{text.copyHelp}</p>
      <div className="cms-copy__row">
        <select
          id="cms-copy-site"
          value={target}
          onChange={event => {
            setTarget(event.target.value)
            setState({})
          }}
        >
          <option value="">{text.copyChoose}</option>
          {others.map(site => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          disabled={!target || state.busy}
          onClick={() => void copy()}
        >
          {text.copyAction}
        </button>
      </div>
      {state.error && (
        <p className="cms-copy__error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  )
}
