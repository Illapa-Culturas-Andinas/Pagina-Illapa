import type { UIFieldServerProps } from 'payload'
import { idOf } from '../../shared/access'
import { adminLanguages } from '../../shared/i18n'
import { apiPublicUrl } from '../../shared/platform'
import { OtmSearch } from './OtmSearch'

/** Buscador del OTM dentro del componente «Itinerario». Sin la API configurada, no aparece. */
export async function OtmItineraries({
  path,
  readOnly,
  req,
  data,
}: UIFieldServerProps & { path: string; readOnly?: boolean }) {
  const apiUrl = apiPublicUrl()
  if (!apiUrl || readOnly) return null
  // Se busca en el idioma del sitio de la página; si aún no tiene sitio, en el del panel.
  const id = idOf(data?.site)
  const site = id
    ? await req.payload
        .findByID({ collection: 'sites', id, req, overrideAccess: false, depth: 0, select: { locale: true } })
        .catch(() => null)
    : null
  const wanted = site?.locale ?? req.i18n.language
  return (
    <OtmSearch
      apiUrl={apiUrl}
      // El campo está junto a la lista de días: `components.3.otm` → `components.3.days`.
      daysPath={path.replace(/[^.]+$/, 'days')}
      siteLanguage={adminLanguages.find(language => wanted.startsWith(language)) ?? 'es'}
    />
  )
}
