'use client'

import { useEffect, useState } from 'react'
import type { Catalog } from '../../declarative/form'

export const catalogURL = '/api/declarative-definitions/catalog'
export const definitionURL = (id: number) => `/api/declarative-definitions/${id}?depth=0`
export const latestDefinitionURL = (site: number, key: string) => '/api/declarative-definitions?' + new URLSearchParams({
  'where[and][0][site][equals]': String(site), 'where[and][1][key][equals]': key, sort: '-version', limit: '1', depth: '0',
})

export type DefinitionDoc = { id: number; site: unknown; key: string; version: number; label: string; attributes: unknown }

// Only requests still in flight are shared. Nothing is retained, so a revoked
// grant or a different account never sees an earlier response.
const pending = new Map<string, Promise<unknown>>()

export function load<T>(url: string): Promise<T> {
  let request = pending.get(url)
  if (!request) {
    request = fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(async response => {
      if ([401, 403, 404].includes(response.status)) throw new Error('Recurso no disponible para su cuenta. Compruebe sus permisos vigentes en el sitio.')
      if (!response.ok) throw new Error('No se pudo consultar el servidor. Recargue la página.')
      return response.json() as Promise<unknown>
    }).finally(() => { pending.delete(url) })
    pending.set(url, request)
  }
  return request as Promise<T>
}

/** Responses are tied to the URL that produced them: a late answer for an
 * earlier selection is never shown for the current one.
 */
export function useResource<T>(url: string | null, attempt: number | string = 0) {
  const [state, setState] = useState<{ request: string; data?: T; error?: string }>({ request: '' })
  const request = url ? `${attempt} ${url}` : ''
  useEffect(() => {
    if (!url) return
    let active = true
    load<T>(url).then(
      data => { if (active) setState({ request, data }) },
      (error: Error) => { if (active) setState({ request, error: error.message }) },
    )
    return () => { active = false }
  }, [url, request])
  const current = request && state.request === request ? state : undefined
  return { data: current?.data, error: current?.error, loading: Boolean(url) && !current }
}

export const useCatalog = () => useResource<Catalog>(catalogURL)
export const useDefinition = (id: number | undefined) => useResource<DefinitionDoc>(id ? definitionURL(id) : null)
