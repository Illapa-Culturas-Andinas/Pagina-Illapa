'use client'

import { useId } from 'react'
import { useActiveSite } from './ActiveSiteProvider'

const languages: Record<string, string> = { en: 'inglés', es: 'español', pt: 'portugués' }

/** Both responsive header instances consume the same authenticated provider. */
export function SiteSelector() {
  const id = useId()
  const { state, busy, error, stale, retry, select, refresh } = useActiveSite()
  const active = state?.sites.find(site => site.siteId === state.active)
  return <div className="illapa-site-selector" data-testid="admin-site-context" data-ready={Boolean(state && !busy && !stale && !error)}>
    {state && state.sites.length > 0 && <>
      <label htmlFor={id}>Sitio activo</label>
      <select id={id} value={state.active ?? ''} disabled={busy || stale} aria-describedby={`${id}-meta`} data-testid="site-selector"
        onChange={event => select(event.target.value)}>
        {!state.active && <option value="">Seleccione un sitio</option>}
        {state.sites.map(site => <option key={site.siteId} value={site.siteId}>{site.name}</option>)}
      </select>
      <span id={`${id}-meta`} className="illapa-site-selector__meta" data-testid="site-selector-meta">{active ? `${active.siteId} · mercado ${active.market} · contenido en ${languages[active.primaryLocale] ?? active.primaryLocale}` : ''}</span>
    </>}
    {stale && <p role="alert">El sitio activo cambió en otra pestaña. Sus cambios siguen en este formulario. Copie los cambios que necesite antes de actualizar el contexto. <button type="button" onClick={refresh}>Actualizar contexto</button></p>}
    {error && <span className="illapa-site-selector__error" role="alert">{error} <button type="button" disabled={busy} onClick={retry}>Reintentar</button></span>}
  </div>
}
