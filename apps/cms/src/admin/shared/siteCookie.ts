import { activeSiteCookie } from '../../shared/activeSite'

/** Guarda el sitio activo en el navegador. */
export function rememberSite(id: number) {
  document.cookie = `${activeSiteCookie}=${id}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`
}
