import { platformApi } from '@platform/contracts/client'

/**
 * La API de la plataforma desde el navegador del panel. Antes de cada llamada pide al CMS el
 * token de quien tiene la sesión: dura minutos y nunca se guarda.
 */
export const browserApi = (apiUrl: string) =>
  platformApi(apiUrl, {
    token: async () => {
      const response = await fetch('/api/platform/token', { credentials: 'include', cache: 'no-store' })
      if (!response.ok) throw new Error('platform token')
      return ((await response.json()) as { token: string }).token
    },
  })
