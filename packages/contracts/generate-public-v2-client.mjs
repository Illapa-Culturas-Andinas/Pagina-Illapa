
const typeOf = schema => {
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  if (schema.enum) return schema.enum.map(value => JSON.stringify(value)).join(' | ')
  if (schema.type === 'integer') return 'number'
  if (schema.type === 'string') return 'string'
  throw new Error('Unsupported public v2 parameter schema')
}

export function generatePublicV2Client(document) {
  const operations = Object.entries(document.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, operation]) => {
    const name = operation.operationId.replace(/V2$/, '')
    const paramsName = name[0].toUpperCase() + name.slice(1) + 'Params'
    const params = operation.parameters.map(({ name, required, schema }) => `${name}${required ? '' : '?'}: ${typeOf(schema)}`)
    const schema = operation.responses[200].content?.['application/json']?.schema.$ref.split('/').at(-1)
    const result = schema ?? (method === 'head' ? 'void' : 'ArrayBuffer')
    const args = params.length ? `params: ${paramsName}` : ''
    const sent = params.length ? 'params' : '{}'
    const keys = JSON.stringify(operation.parameters.map(parameter => parameter.name))
    return { name, schema, type: params.length ? `export type ${paramsName} = { ${params.join('; ')} }` : '',
      method: `  ${name}(${args}): Promise<${result}> {
    return this.transport.request(${JSON.stringify(name)}, ${JSON.stringify(method.toUpperCase())}, ${JSON.stringify(path)}, ${sent}, ${keys})
  }` }
  }))
  const names = operations.flatMap(operation => operation.schema ?? [])
  const navigation = names.filter(name => !['PublicPageV2', 'PublicSettingsV2'].includes(name)).join(', ')
  return `// Generado por generate-public-v2.mjs a partir del contrato OpenAPI. No editar.
import { PublicV2Transport } from './public-v2.runtime.ts'
import type { ${navigation} } from './public-navigation-v2.ts'
import type { PublicPageV2 } from './public-page-v2.ts'
import type { PublicSettingsV2 } from './public-settings-v2.ts'
export type { ${names.join(', ')} }
export { PublicV2ContractError, PublicV2HttpError, PublicV2UnavailableError } from './public-v2.runtime.ts'
${operations.map(operation => operation.type).filter(Boolean).join('\n')}

export class PublicV2Client {
  private readonly transport: PublicV2Transport

  constructor(origin: string, fetcher: typeof fetch = fetch, timeoutMs = 10000) {
    this.transport = new PublicV2Transport(origin, fetcher, timeoutMs)
  }

${operations.map(operation => operation.method).join('\n')}
}
`
}
