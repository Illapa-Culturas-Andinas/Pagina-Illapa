import type { PayloadRequest } from 'payload'
import { isAdmin, siteIds } from './roles.ts'

/** El sitio activo es una preferencia del navegador: estrecha lo que se lista y
 * decide el sitio de lo que se crea. Nunca amplía permisos. */
export const activeSiteCookie = 'illapa-site'

export function cookieSite(cookieHeader: string | null | undefined): number | null {
  const match = /(?:^|;\s*)illapa-site=(\d{1,12})(?:;|$)/.exec(cookieHeader ?? '')
  return match ? Number(match[1]) : null
}

/** Sitio activo válido para la cuenta de la petición, o `null`. */
export function activeSite(req: PayloadRequest): number | null {
  const user = req.user as Parameters<typeof isAdmin>[0]
  if (!user) return null
  const chosen = cookieSite(req.headers?.get('cookie'))
  if (isAdmin(user)) return chosen
  const mine = siteIds(user)
  return chosen !== null && mine.includes(chosen) ? chosen : mine[0] ?? null
}
