import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

/** Tres roles. El administrador gestiona toda la plataforma; el jefe de área, a los editores de su
 * área; el editor, el contenido. Los dos últimos trabajan solo en los sitios que tienen asignados. */
export const roles = ['admin', 'lead', 'editor'] as const
export type Role = (typeof roles)[number]

export type Account = {
  id: number | string
  role?: Role | null
  principal?: boolean | null
  area?: number | { id: number } | null
  sites?: (number | { id: number })[] | null
}
const account = (req: PayloadRequest) => req.user as Account | null

export const isAdmin = (user: Account | null | undefined) => user?.role === 'admin'
/**
 * Qué puede hacer con las claves de la API: el administrador, con todas; una persona de un área que usa la
 * API (los programadores), con las suyas; el resto, nada.
 */
export function apiAccess(user: unknown): 'all' | 'own' | null {
  const { role, area } = (user ?? {}) as { role?: unknown; area?: unknown }
  if (role === 'admin') return 'all'
  return area && typeof area === 'object' && (area as { usesApi?: unknown }).usesApi === true ? 'own' : null
}
/** Hay un solo administrador principal (collections/users/hierarchy.ts). */
export const isPrincipal = (user: Account | null | undefined) => isAdmin(user) && Boolean(user?.principal)
/** El área que dirige esta cuenta; `null` si no es jefe de ninguna. */
export const ledArea = (user: Account | null | undefined): number | null =>
  user?.role === 'lead' ? (idOf(user.area) ?? null) : null
/** Quien puede dar de alta a otras personas y revisar su trabajo. */
export const managesPeople = (user: Account | null | undefined) => isAdmin(user) || ledArea(user) !== null

/** Si `actor` puede cambiar los accesos de `target` (contraseña, dos pasos, baja), siendo otra persona. */
export function outranks(actor: Account | null | undefined, target: Omit<Account, 'id'>) {
  if (isPrincipal(actor)) return true
  if (isAdmin(actor)) return target.role === 'lead' || target.role === 'editor'
  const area = ledArea(actor)
  return area !== null && target.role === 'editor' && Number(idOf(target.area)) === area
}
export const siteIds = (user: Account | null | undefined): number[] =>
  (user?.sites ?? []).map(site => (typeof site === 'object' ? site.id : site))

/** Identificador de una relación, venga como documento o como número. */
export const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id: number }).id : (value as number | null | undefined)

export const anyone: Access = () => true
export const signedIn: Access = ({ req }) => Boolean(req.user)
export const adminOnly: Access = ({ req }) => isAdmin(account(req))
export const adminField: FieldAccess = ({ req }) => isAdmin(account(req))

/** Documentos con campo `site`: el administrador ve todos; el editor, los de sus sitios. */
export const inMySites: Access = ({ req }) => {
  const user = account(req)
  if (!user) return false
  return isAdmin(user) ? true : ({ site: { in: siteIds(user) } } satisfies Where)
}
