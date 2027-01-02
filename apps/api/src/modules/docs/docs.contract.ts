import { createRequire } from 'node:module'
import type { DocsConfig } from '../../core/config.js'
import { openapi } from '../../core/integrations.js'

const read = createRequire(import.meta.url)

/** Contratos internos: lo que usan la web y el panel. Se muestran solo con `API_DOCS_INTERNAL=true`. */
const internal = {
  cms: ['Interna · Lectura del CMS', 'openapi'],
  inquiries: ['Interna · Consultas de la web', 'inquiry-v1.openapi'],
  claims: ['Interna · Libro de reclamaciones', 'claim-v1.openapi'],
  reviews: ['Interna · Reseñas', 'reviews-v1.openapi'],
  webhooks: ['Interna · Avisos del CMS', 'webhooks-v1.openapi'],
  assistant: ['Interna · Asistente', 'assistant-v1.openapi'],
  otm: ['Interna · OTM', 'otm-v1.openapi'],
  seo: ['Interna · SEO', 'seo-v1.openapi'],
  keys: ['Interna · Claves de la API', 'keys-v1.openapi'],
} as const

/** Los documentos que se publican, por su nombre en la dirección. El primero es el que ven otras empresas. */
export function documents({ brand, apiUrl, internal: all }: DocsConfig): Map<string, { title: string; body: object }> {
  const title = brand ? `${brand} · ${openapi.info.title}` : openapi.info.title
  const address = apiUrl ?? ''
  const body = {
    ...openapi,
    info: {
      ...openapi.info,
      title,
      description: address
        ? openapi.info.description.replaceAll('https://DIRECCION-DE-LA-API', address)
        : openapi.info.description,
    },
    servers: [{ url: apiUrl ?? '/', description: openapi.servers[0].description }],
  }
  const found = new Map([['openapi', { title, body }]])
  if (all)
    for (const [name, [label, file]] of Object.entries(internal))
      found.set(name, { title: label, body: read(`@platform/contracts/${file}.json`) })
  return found
}
