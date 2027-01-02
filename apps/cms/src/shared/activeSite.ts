import type { CollectionAfterLoginHook, PayloadRequest } from 'payload'
import { isAdmin, siteIds } from './access.ts'

/** El sitio activo es una preferencia del navegador: estrecha lo que se lista y
 * decide el sitio de lo que se crea. Nunca amplía permisos. */
export const activeSiteCookie = 'cms-site'

export function cookieSite(cookieHeader: string | null | undefined): number | null {
  const match = /(?:^|;\s*)cms-site=(\d{1,12})(?:;|$)/.exec(cookieHeader ?? '')
  return match ? Number(match[1]) : null
}

/** Sitio activo válido para la cuenta de la petición, o `null`. */
export function activeSite(req: PayloadRequest): number | null {
  const user = req.user as Parameters<typeof isAdmin>[0]
  if (!user) return null
  const chosen = cookieSite(req.headers?.get('cookie'))
  if (isAdmin(user)) return chosen
  const mine = siteIds(user)
  return chosen !== null && mine.includes(chosen) ? chosen : (mine[0] ?? null)
}

/**
 * El administrador elige sitio cada vez que entra: se olvida el de la última sesión, para que nadie
 * cambie un mercado creyendo que está en otro.
 */
export const askSiteOnLogin: CollectionAfterLoginHook = ({ req, user }) => {
  if (!isAdmin(user) || req.context.passwordCheck) return user // comprobar la contraseña no es entrar
  req.responseHeaders ??= new Headers()
  req.responseHeaders.append('Set-Cookie', `${activeSiteCookie}=; Path=/; Max-Age=0; SameSite=Lax`)
  return user
}
