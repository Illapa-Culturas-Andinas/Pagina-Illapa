import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { openapi } from './public-v1.openapi.mjs'

const dir = dirname(fileURLToPath(import.meta.url))
export const spec = JSON.stringify(openapi, null, 2) + '\n'
const named = schema => schema.$ref?.split('/').at(-1)
function typeOf(schema) {
  if (schema.$ref) return named(schema)
  if ('const' in schema) return JSON.stringify(schema.const)
  if (schema.enum) return schema.enum.map(value => JSON.stringify(value)).join(' | ')
  if (schema.oneOf) return schema.oneOf.map(typeOf).join(' | ')
  if (schema.type === 'array') return `Array<${typeOf(schema.items)}>`
  if (schema.type === 'object') {
    const fields = Object.entries(schema.properties ?? {}).map(([key, value]) => `${JSON.stringify(key)}${schema.required?.includes(key) ? '' : '?'}: ${typeOf(value)}`)
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') fields.push(`[key: string]: ${typeOf(schema.additionalProperties)}`)
    return `{ ${fields.join('; ')} }`
  }
  return { string: 'string', integer: 'number', number: 'number', boolean: 'boolean', null: 'null' }[schema.type] ?? 'unknown'
}
const types = Object.entries(openapi.components.schemas).map(([name, schema]) => `export type ${name} = ${typeOf(schema)}`).join('\n')
const operations = Object.entries(openapi.paths).flatMap(([path, item]) => Object.entries(item).map(([method, operation]) => ({ path, method, operation })))
const operationTypes = operations.map(({ operation }) => {
  const fields = operation.parameters.map(param => `${param.name}${param.required ? '' : '?'}: ${typeOf(param.schema)}`).join('; ')
  return `export type ${operation.operationId[0].toUpperCase() + operation.operationId.slice(1)}Params = { ${fields} }`
}).join('\n')
const methods = operations.map(({ path, method, operation }) => {
  const id = operation.operationId
  const params = id[0].toUpperCase() + id.slice(1) + 'Params'
  const body = method === 'head' ? 'void' : path.endsWith('/image') ? 'ArrayBuffer' : named(operation.responses['200'].content['application/json'].schema)
  const mode = method === 'head' ? 'return' : path.endsWith('/image') ? 'return response.arrayBuffer()' : `return response.json() as Promise<${body}>`
  return `  async ${id}(params: ${params}): Promise<${body}> {\n    ${method === 'head' ? 'await' : 'const response = await'} this.request(${JSON.stringify(method.toUpperCase())}, ${JSON.stringify(path)}, params)\n    ${mode}\n  }`
}).join('\n')
export const client = `// Generated from public-v1.openapi.json by generate-public-v1.mjs. Do not edit.\n${types}\n${operationTypes}\n\nexport class PublicV1HttpError extends Error {\n  readonly status: number\n  readonly body: unknown\n  constructor(status: number, body: unknown) { super(\`Public v1 HTTP \${status}\`); this.status = status; this.body = body }\n}\n\nexport class PublicV1Client {\n  readonly baseUrl: string\n  readonly fetcher: typeof fetch\n  constructor(baseUrl: string, fetcher: typeof fetch = fetch) { this.baseUrl = baseUrl; this.fetcher = fetcher }\n  private async request(method: string, path: string, params: Record<string, string | number | undefined>): Promise<Response> {\n    const url = new URL(path, this.baseUrl)\n    for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, String(value))\n    const response = await this.fetcher(url, { method, cache: 'no-store' })\n    if (!response.ok) {\n      const body = path.endsWith('/image') ? null : await response.json()\n      throw new PublicV1HttpError(response.status, body)\n    }\n    return response\n  }\n${methods}\n}\n`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await writeFile(join(dir, 'public-v1.openapi.json'), spec)
  await writeFile(join(dir, 'public-v1.client.ts'), client)
}
