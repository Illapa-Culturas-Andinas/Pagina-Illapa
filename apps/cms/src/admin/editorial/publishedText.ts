/** HU-01 (RF-04) · Textos de «Ver la página publicada». Sin imports, para probarlos aparte.
 *
 * El servidor decide si hay URL (`publishedUrl`) y, si no la hay para ningún
 * registro del sitio, por qué (`publishedUnavailable`); aquí solo se redacta. */
const siteReasons: Record<string, { short: string; full: string }> = {
  'sin-url': { short: 'Sitio sin URL del frontend',
    full: 'Este sitio no tiene registrada la URL de su web (frontend), así que el CMS no sabe dónde mostrar sus páginas publicadas. Quien administra los sitios puede indicarla en la ficha del sitio, en «Sitios y mercados».' },
  'sin-ruta-base': { short: 'Falta comprobar la web del sitio',
    full: 'La web de este sitio se registró antes de que el CMS guardara bajo qué ruta lo sirve. Para ver las páginas publicadas, quien administra los sitios debe abrir la ficha del sitio en «Sitios y mercados» y volver a guardarla: vuelva a guardar con la misma URL y el CMS comprobará la web.' },
}

/** Explicación completa del motivo que afecta a todo el sitio; `null` si no hay ninguno. */
export const publishedSiteReason = (unavailable: string | null | undefined): string | null =>
  unavailable && Object.hasOwn(siteReasons, unavailable) ? siteReasons[unavailable].full : null

/** Por qué no se puede ver la versión publicada de un registro; `null` si se puede.
 * `scope: 'site'` remite a la explicación común del sitio. */
export function publishedReason(row: { url: string | null; pathname: string | null; unavailable: string | null | undefined }): { scope: 'site' | 'page'; short: string } | null {
  if (row.url) return null
  if (row.unavailable && Object.hasOwn(siteReasons, row.unavailable)) return { scope: 'site', short: siteReasons[row.unavailable].short }
  return { scope: 'page', short: row.pathname ? 'La web no sirve esta ruta' : 'Sin versión publicada' }
}

export const publishedFrameTitle = (title: string) => `Página publicada: ${title}`

/** HU-04 (RF-12) · Vista previa del borrador. */
export const previewFrameTitle = (title: string) => `Vista previa del borrador: ${title}`

/** Enlace del CMS que acuña un token nuevo y redirige a la web del sitio. `version`
 * no decide nada en el servidor (siempre se muestra la última versión guardada):
 * hace que el marco se recargue al guardar. `null` si los datos no son válidos. */
export function previewLinkHref(siteId: string, id: string, version: string | null | undefined): string | null {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(siteId) || siteId.length > 64 || !/^[1-9]\d{0,15}$/.test(id)) return null
  const query = new URLSearchParams({ siteId, id })
  if (version && /^[1-9]\d{0,15}$/.test(version)) query.set('v', version)
  return '/api/editorial/preview-link?' + query.toString()
}

/** La vista previa solo necesita la web registrada del sitio, no su ruta base. */
export const previewAvailable = (unavailable: string | null | undefined) => unavailable !== 'sin-url'
