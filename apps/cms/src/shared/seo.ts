import type { SeoGrant } from '@platform/contracts/client'
import type { PayloadRequest } from 'payload'
import type { Site } from '../payload-types.ts'
import { activeSite } from './activeSite.ts'

/** Forma de cada identificador de medición, tal como lo da su herramienta. */
export const measurementShapes = {
  tagManager: /^GTM-[A-Z0-9]{4,12}$/,
  analyticsTag: /^G-[A-Z0-9]{6,14}$/,
  clarity: /^[a-z0-9]{6,20}$/,
  searchConsole: /^(sc-domain:[a-z0-9-]+(\.[a-z0-9-]+)+|https?:\/\/[^\s/]+\/\S*)$/,
  analyticsProperty: /^\d{4,15}$/,
  address: /^https?:\/\/[^\s/]+(\/\S*)?$/,
} as const

/** Lo que la API puede leer de un sitio, según su ficha. */
export function seoGrant({ siteId, url, measurement }: Pick<Site, 'siteId' | 'url' | 'measurement'>): SeoGrant {
  const { address, searchConsole, analyticsProperty } = measurement ?? {}
  return {
    siteId,
    url,
    ...(address && { measured: address }),
    ...(searchConsole && { searchConsole }),
    ...(analyticsProperty && { analytics: analyticsProperty }),
  }
}

/** El sitio activo de quien hace la petición, si puede verlo. */
export async function seoSite(req: PayloadRequest): Promise<Site | null> {
  const id = activeSite(req)
  if (id === null) return null
  return req.payload.findByID({
    collection: 'sites',
    id,
    req,
    overrideAccess: false,
    depth: 0,
    disableErrors: true,
  })
}
