import { platformApi } from '@platform/contracts/client'

/**
 * La API de la plataforma desde el navegador del panel. Antes de cada llamada pide al CMS el
 * token de quien tiene la sesión: dura minutos y nunca se guarda. Con `scope: 'assistant'` el
 * token lleva además el permiso con el que el asistente actúa en el CMS en nombre de esa persona; con
 * `scope: 'seo'`, el de leer los resultados del sitio activo.
 */
export const browserApi = (apiUrl: string, scope?: 'assistant' | 'seo') =>
  platformApi(apiUrl, {
    token: async () => {
      const response = await fetch(`/api/platform/token${scope ? `?scope=${scope}` : ''}`, {
        credentials: 'include',
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('platform token')
      return ((await response.json()) as { token: string }).token
    },
  })
