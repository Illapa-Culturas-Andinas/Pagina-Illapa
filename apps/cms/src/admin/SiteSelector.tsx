'use client'

import { useEffect, useId, useState } from 'react'

type Site = { siteId: string; name: string; market: string; primaryLocale: string; status: string; roles: string[] }
type State = { active: string | null; sites: Site[] }

const languages: Record<string, string> = { en: 'inglés', es: 'español', pt: 'portugués' }
/** Dispatched before switching; an editor with unsaved changes cancels it. */
const siteChangeEvent = 'illapa:before-site-change'
// The header mounts this selector more than once. Without a shared guard every
// instance auto-selects on a null active site and the last POST wins, so the
// first site of each response ordering races and reloads interrupt each other.
let autoSelecting = false

async function call(method: 'GET' | 'POST', body?: unknown): Promise<State & { site?: Site }> {
  const response = await fetch('/api/editorial/active-site', { method, credentials: 'same-origin', cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.errors?.[0]?.message ?? 'No se pudo cambiar el sitio activo.')
  return data
}

/** ADR-007 §2.2: administrative site context next to the profile. The server
 * only accepts sites the user holds a live membership on; the choice narrows
 * every list, form, relation and setting, and never grants access. */
export function SiteSelector() {
  const id = useId()
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const select = async (siteId: string, confirmed: boolean) => {
    if (!confirmed) {
      const event = new Event(siteChangeEvent, { cancelable: true })
      if (!window.dispatchEvent(event) && !window.confirm('Hay cambios sin guardar en el formulario. Si cambia de sitio se descartarán. ¿Desea cambiar de sitio igualmente?')) return
    }
    setBusy(true); setError('')
    try {
      await call('POST', { siteId })
      // A full reload re-reads lists, forms, relations, media and settings in the new context.
      window.location.reload()
    } catch (reason) { setError((reason as Error).message); setBusy(false) }
  }

  useEffect(() => {
    let alive = true
    call('GET').then(result => {
      if (!alive) return
      setState(result)
      // Every session works inside one site: select the first accessible one.
      if (!result.active && result.sites.length && !autoSelecting) {
        autoSelecting = true
        void select(result.sites[0].siteId, true)
      }
    }).catch(reason => { if (alive) setError((reason as Error).message) })
    return () => { alive = false }
  }, [])

  if (!state || !state.sites.length) return error ? <p className="illapa-site-selector__error" role="alert">{error}</p> : null
  const active = state.sites.find(site => site.siteId === state.active)
  return <div className="illapa-site-selector">
    <label htmlFor={id}>Sitio activo</label>
    <select id={id} value={state.active ?? ''} disabled={busy} aria-describedby={`${id}-meta`} data-testid="site-selector"
      onChange={event => void select(event.target.value, false)}>
      {!state.active && <option value="">Seleccione un sitio</option>}
      {state.sites.map(site => <option key={site.siteId} value={site.siteId}>{site.name}</option>)}
    </select>
    <span id={`${id}-meta`} className="illapa-site-selector__meta" data-testid="site-selector-meta">{active ? `${active.siteId} · mercado ${active.market} · contenido en ${languages[active.primaryLocale] ?? active.primaryLocale}` : ''}</span>
    {error && <span className="illapa-site-selector__error" role="alert">{error}</span>}
  </div>
}
