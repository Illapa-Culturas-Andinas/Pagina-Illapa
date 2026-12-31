import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** El contrato con otros sistemas. De él sale también su documentación (`modules/docs`). */
export const openapi = createRequire(import.meta.url)('@platform/contracts/integrations-v1.openapi.json')

interface Parameter {
  in: string
  name: string
  required?: boolean
  schema: object
}

const resolve = (parameter: { $ref?: string } & Parameter): Parameter =>
  parameter.$ref ? openapi.components.parameters[parameter.$ref.split('/').at(-1)!] : parameter

const ajv = new Ajv2020({ strict: true, coerceTypes: true, useDefaults: true })

/** Comprueba los parámetros de una ruta tal como los describe el contrato: desconocidos o mal formados se rechazan. */
export function parametersOf<Query>(path: string, place: 'query' | 'path') {
  const parameters: Parameter[] = openapi.paths[path].get.parameters.map(resolve)
  const own = parameters.filter(parameter => parameter.in === place)
  return ajv.compile<Query>({
    type: 'object',
    additionalProperties: false,
    required: own.filter(({ required }) => required).map(({ name }) => name),
    properties: Object.fromEntries(own.map(({ name, schema }) => [name, schema])),
  })
}

/** Comprueba un cuerpo con uno de los esquemas del contrato. */
export function bodyOf<Body>(schema: string) {
  const strict = new Ajv2020({ strict: true })
  strict.addSchema(openapi.components.schemas.Source, '#/components/schemas/Source')
  return strict.compile<Body>(openapi.components.schemas[schema])
}
