'use client'
import { useEffect, useState } from 'react'

type Site = { id: number; site_id: string; primary_locale: string; capabilities: string[] }
type Asset = { id: number; kind: string; title?: string; alt?: string; rightsHolder: string; license: string; rightsEvidence: string; state: string; revision: string }
type Withdrawal = { media_id: number; reason: string; actor_id: number; occurred_at: string }
async function api(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, cache: 'no-store' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.errors?.[0]?.message || 'Operación rechazada')
  return result
}

export function MediaWorkspace() {
  const [sites, setSites] = useState<Site[]>([])
  const [siteId, select] = useState('')
  const [assets, setAssets] = useState<Asset[]>([])
  const [withdrawals, setWithdrawals] = useState<Record<number, Withdrawal>>({})
  const [message, report] = useState('')
  const [previous, correct] = useState('')
  const [refresh, reload] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const site = sites.find(row => row.site_id === siteId)
  useEffect(() => {
    Promise.all([api('/api/editorial/workspace'), api('/api/editorial/active-site')]).then(([result, selection]) => {
      const permitted = result.sites.filter((site: Site) => site.capabilities.includes('media.read') &&
        (!selection.active || site.site_id === selection.active))
      setSites(permitted)
      if (selection.active && permitted.length) select(selection.active)
    }).catch(error => report(error.message))
  }, [])
  useEffect(() => {
    let active = true
    if (site) Promise.all([
      api('/api/media?depth=0&locale=all&where[site][equals]=' + site.id + '&page=' + page),
      api('/api/editorial/workspace?siteId=' + encodeURIComponent(site.site_id) + '&mode=withdrawals'),
    ]).then(([result,audit]) => { if (active) {
      setAssets(result.docs); setPages(result.totalPages)
      setWithdrawals(Object.fromEntries((audit.withdrawals as Withdrawal[]).map(row => [row.media_id,row])))
    } })
      .catch(error => { if (active) report(error.message) })
    return () => { active = false }
  }, [site, refresh, page])
  async function submit(url: string, init: RequestInit) {
    try { const result = await api(url, init); report('Estado guardado: ' + result.state); correct(''); reload(i => i + 1) }
    catch (error) { report(String(error)) }
  }
  const parent = assets.find(asset => asset.revision === previous)
  const originalText = (name: string, locale?: string) => {
    if (!parent) return ''
    const value: unknown = Reflect.get(parent, name)
    if (typeof value === 'string') return value
    return locale && value && typeof value === 'object' ? String(Reflect.get(value, locale) || '') : ''
  }
  const localized = (value: unknown) => value && typeof value === 'object' ? Object.values(value).filter(Boolean).join(' / ') : String(value || '')
  return <main><h1>Medios editoriales</h1><label>Sitio <select value={siteId} onChange={event => { correct(''); select(event.target.value); setAssets([]); setWithdrawals({}); setPage(1); report('') }}>
    <option value="">Seleccione un sitio</option>{sites.map(s => <option key={s.id}>{s.site_id}</option>)}</select></label>
    {site?.capabilities.includes('media.manage') && <form key={siteId + previous} onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); data.set('siteId',siteId); void submit('/api/editorial/media/upload',{ method:'POST',body:data }) }}>
      <h2>{previous ? 'Corregir revisión ' + previous : 'Cargar una revisión'}</h2>
      {previous && <><input type="hidden" name="previousRevision" value={previous} /><button type="button" onClick={() => correct('')}>Cancelar corrección</button></>}
      <label>URL de procedencia (opcional) <input name="sourceUrl" defaultValue={originalText("sourceUrl")} type="url" maxLength={2000} /></label>
      {Object.entries({title:'Título en el idioma del sitio',alt:'Texto alternativo o descripción',rightsHolder:'Titular de derechos',license:'Licencia',rightsEvidence:'Evidencia del permiso'}).map(([name,label]) =>
        <p key={name}><label>{label} <input name={name} defaultValue={originalText(name, site.primary_locale)} required maxLength={2000} /></label></p>)}
      {(['en','es','pt'] as const).filter(locale => locale !== site.primary_locale).map(locale =>
        <fieldset key={locale}><legend>Traducción opcional {locale.toUpperCase()}</legend>
          <label>Título {locale.toUpperCase()} <input name={'title_' + locale} defaultValue={originalText('title', locale)} maxLength={2000} /></label>
          <label>Alt {locale.toUpperCase()} <input name={'alt_' + locale} defaultValue={originalText('alt', locale)} maxLength={2000} /></label>
        </fieldset>)}
      <label>Archivo (máximo 12 MiB; opcional al corregir) <input type="file" required={!previous} name="file" accept="image/png,image/webp,image/avif,image/jpeg,application/pdf" /></label>
      <button type="submit">Crear borrador</button></form>}
    <p role="status">{message}</p>
    {site && assets.map(asset => <section key={asset.id}><h2>{localized(asset.title)}</h2>
      <p>{localized(asset.alt)}</p><p>{asset.rightsHolder} · {asset.license} · {asset.rightsEvidence}</p>
      <p>{withdrawals[asset.id] ? 'withdrawn' : asset.state} · {asset.revision}</p>
      {withdrawals[asset.id] && <p>Retirado: {withdrawals[asset.id].reason} · actor #{withdrawals[asset.id].actor_id} · {withdrawals[asset.id].occurred_at}</p>}
      {!withdrawals[asset.id] && ['original','card','hero','document'].filter(v => asset.kind === 'document' ? v === 'document' : v !== 'document').map(v =>
        <p key={v}><a href={'/assets/' + asset.revision + '/' + v + (asset.state === 'published' ? '' : '?preview=1')}>{v}</a></p>)}
      {asset.state === 'returned' && site.capabilities.includes('media.manage') && <button onClick={() => { correct(asset.revision); window.scrollTo(0, 0) }}>Corregir con una nueva revisión</button>}
      {asset.state === 'published' && !withdrawals[asset.id] && site.capabilities.includes('media.publish') && <form onSubmit={event => {
        event.preventDefault()
        const reason = new FormData(event.currentTarget).get('reason')
        void submit('/api/editorial/media/transition', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: asset.id, revision: asset.revision, action: 'withdraw', reason }) })
      }}><label>Motivo de retirada <input required maxLength={2000} name="reason" /></label><button>Retirar publicación</button></form>}
      {([['draft','media.manage','submit','Enviar a revisión'],['in-review','media.review','approve','Aprobar'],['in-review','media.review','return','Devolver'],['approved','media.publish','publish','Publicar']] as const)
        .filter(([state,capability]) => state === asset.state && site.capabilities.includes(capability)).map(([, ,action,label]) =>
        <button key={action} onClick={() => void submit('/api/editorial/media/transition',{ method:'POST',headers:{'content-type':'application/json'}, body:JSON.stringify({id:asset.id,revision:asset.revision,action}) })}>{label}</button>)}</section>)}
    {site && pages > 1 && <p><button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button> {page}/{pages} <button disabled={page>=pages} onClick={()=>setPage(page+1)}>Siguiente</button></p>}
  </main>
}
