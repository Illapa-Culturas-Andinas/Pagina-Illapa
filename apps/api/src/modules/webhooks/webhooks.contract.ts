import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** «El contenido público cambió», con las direcciones recién publicadas de cada sitio. */
export interface ContentChanged {
  event: 'content.changed'
  published: { siteUrl: string; urls: string[] }[]
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/webhooks-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
for (const [name, schema] of Object.entries(openapi.components.schemas))
  ajv.addSchema(schema as object, `#/components/schemas/${name}`)
export const validateContentChanged = ajv.compile<ContentChanged>(openapi.components.schemas.ContentChanged)
