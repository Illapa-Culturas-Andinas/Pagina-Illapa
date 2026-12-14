import { activeSiteCookie } from '../../shared/activeSite'

/** Guarda (o borra) el sitio activo en el navegador. */
export function rememberSite(id: number | null) {
  document.cookie =
    id === null
      ? `${activeSiteCookie}=; Path=/; Max-Age=0; SameSite=Lax`
      : `${activeSiteCookie}=${id}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`
}
