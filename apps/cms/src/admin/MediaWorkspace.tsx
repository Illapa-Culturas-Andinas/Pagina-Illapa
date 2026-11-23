'use client'
import { useEffect, useState } from 'react'

type Site = { id: number; site_id: string; primary_locale: string; roles: string[] }
type Asset = { id: number; kind: string; title?: string; alt?: string; rightsHolder: string; license: string; rightsEvidence: string; state: string; revision: string }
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
  const [message, report] = useState('')
  const [refresh, reload] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const site = sites.find(row => row.site_id === siteId)
  useEffect(() => { api('/api/editorial/workspace').then(result => setSites(result.sites)).catch(error => report(error.message)) }, [])
  useEffect(() => {
    let active = true
    if (site) api('/api/media?depth=0&locale=all&where[site][equals]=' + site.id + '&page=' + page)
      .then(result => { if (active) { setAssets(result.docs); setPages(result.totalPages) } })
      .catch(error => { if (active) report(error.message) })
    return () => { active = false }
  }, [site, refresh, page])
  async function submit(url: string, init: RequestInit) {
    try { const result = await api(url, init); report('Estado guardado: ' + result.state); reload(i => i + 1) }
    catch (error) { report(String(error)) }
  }
  const localized = (value: unknown) => value && typeof value === 'object' ? Object.values(value).filter(Boolean).join(' / ') : String(value || '')
  return <main><h1>Medios editoriales</h1><label>Sitio <select value={siteId} onChange={event => { select(event.target.value); setAssets([]); setPage(1); report('') }}>
    <option value="">Seleccione un sitio</option>{sites.map(s => <option key={s.id}>{s.site_id}</option>)}</select></label>
    {site?.roles.includes('editor') && <form key={siteId} onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); data.set('siteId',siteId); void submit('/api/editorial/media/upload',{ method:'POST',body:data }) }}>
      <h2>Cargar una revisión</h2>
      {Object.entries({title:'Título en el idioma del sitio',alt:'Texto alternativo o descripción',rightsHolder:'Titular de derechos',license:'Licencia',rightsEvidence:'Evidencia del permiso'}).map(([name,label]) =>
        <p key={name}><label>{label} <input name={name} required maxLength={2000} /></label></p>)}
      {(['en','es','pt'] as const).filter(locale => locale !== site.primary_locale).map(locale =>
        <fieldset key={locale}><legend>Traducción opcional {locale.toUpperCase()}</legend>
          <label>Título {locale.toUpperCase()} <input name={'title_' + locale} maxLength={2000} /></label>
          <label>Alt {locale.toUpperCase()} <input name={'alt_' + locale} maxLength={2000} /></label>
        </fieldset>)}
      <label>Archivo (máximo 12 MiB) <input type="file" required name="file" accept="image/png,image/webp,image/avif,image/jpeg,application/pdf" /></label>
      <button type="submit">Crear borrador</button></form>}
    <p role="status">{message}</p>
    {site && assets.map(asset => <section key={asset.id}><h2>{localized(asset.title)}</h2>
      <p>{localized(asset.alt)}</p><p>{asset.rightsHolder} · {asset.license} · {asset.rightsEvidence}</p>
      <p>{asset.state} · {asset.revision}</p>
      {['original','card','hero','document'].filter(v => asset.kind === 'document' ? v === 'document' : v !== 'document').map(v =>
        <p key={v}><a href={'/assets/' + asset.revision + '/' + v + (asset.state === 'published' ? '' : '?preview=1')}>{v}</a></p>)}
      {([['draft','editor','submit','Enviar a revisión'],['in-review','reviewer','approve','Aprobar'],['in-review','reviewer','return','Devolver'],['approved','publisher','publish','Publicar']] as const)
        .filter(([state,role]) => state === asset.state && site.roles.includes(role)).map(([, ,action,label]) =>
        <button key={action} onClick={() => void submit('/api/editorial/media/transition',{ method:'POST',headers:{'content-type':'application/json'}, body:JSON.stringify({id:asset.id,revision:asset.revision,action}) })}>{label}</button>)}</section>)}
    {site && pages > 1 && <p><button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button> {page}/{pages} <button disabled={page>=pages} onClick={()=>setPage(page+1)}>Siguiente</button></p>}
  </main>
}
