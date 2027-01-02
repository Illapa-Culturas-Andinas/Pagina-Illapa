import { type CollectionBeforeValidateHook, type FilterOptions, type PayloadRequest, ValidationError } from 'payload'
import { type Account, idOf, isAdmin, ledArea, siteIds } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'

const sitesOf = async (req: PayloadRequest, area: number) =>
  siteIds(
    (await req.payload.findByID({
      collection: 'areas',
      id: area,
      req,
      overrideAccess: true,
      depth: 0,
    })) as Pick<Account, 'id' | 'sites'>,
  )

/**
 * Cada cuenta encaja en su área, venga del panel o de la API: el jefe trabaja en todos los sitios del
 * área; el editor, en los que se le den de ellos, o en todos si no se elige ninguno. Lo que un jefe da
 * de alta es siempre un editor de su propia área.
 */
export const fitArea: CollectionBeforeValidateHook = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  const led = ledArea(req.user as Account | null)
  if (operation === 'create' && led !== null) Object.assign(data, { role: 'editor', area: led })

  const role = data.role ?? originalDoc?.role
  if (role === 'admin') return { ...data, area: null }
  const area = Number(idOf(data.area === undefined ? originalDoc?.area : data.area)) || null
  if (area === null) {
    if (role !== 'lead') return data
    throw new ValidationError(
      { collection: 'users', errors: [{ path: 'area', message: say(req, errors.leadNeedsArea) }], req },
      req.t,
    )
  }
  const available = await sitesOf(req, area)
  const chosen = siteIds({ id: 0, sites: data.sites === undefined ? originalDoc?.sites : data.sites }).map(Number)
  const kept = role === 'lead' ? [] : available.filter(site => chosen.includes(site))
  return { ...data, sites: kept.length ? kept : available }
}

/** Los sitios que se pueden elegir para una cuenta: los de su área. */
export const eligibleSites: FilterOptions = async ({ data, req }) => {
  const user = req.user as Account | null
  if (user && !isAdmin(user)) return { id: { in: siteIds(user) } }
  const area = Number(idOf(data?.area)) || null
  return area === null ? true : { id: { in: await sitesOf(req, area) } }
}
