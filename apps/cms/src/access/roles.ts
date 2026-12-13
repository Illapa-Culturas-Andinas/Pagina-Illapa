import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

/** Solo existen dos roles. El administrador gestiona toda la plataforma; el editor,
 * el contenido de los sitios que tiene asignados. */
export const roles = ['admin', 'editor'] as const
export type Role = typeof roles[number]

type Account = { id: number | string; role?: Role | null; sites?: (number | { id: number })[] | null }
const account = (req: PayloadRequest) => req.user as Account | null

export const isAdmin = (user: Account | null | undefined) => user?.role === 'admin'
export const siteIds = (user: Account | null | undefined): number[] =>
  (user?.sites ?? []).map(site => typeof site === 'object' ? site.id : site)

export const anyone: Access = () => true
export const signedIn: Access = ({ req }) => Boolean(req.user)
export const adminOnly: Access = ({ req }) => isAdmin(account(req))
export const adminField: FieldAccess = ({ req }) => isAdmin(account(req))

/** Documentos con campo `site`: el administrador ve todos; el editor, los de sus sitios. */
export const inMySites: Access = ({ req }) => {
  const user = account(req)
  if (!user) return false
  return isAdmin(user) ? true : { site: { in: siteIds(user) } } satisfies Where
}

/** Lectura de contenido con borradores: el público solo recibe lo publicado. */
export const publishedOrInMySites: Access = args => {
  if (!args.req.user) return { _status: { equals: 'published' } }
  return inMySites(args)
}

export const selfOrAdmin: Access = ({ req }) => {
  const user = account(req)
  if (!user) return false
  return isAdmin(user) ? true : { id: { equals: user.id } }
}
