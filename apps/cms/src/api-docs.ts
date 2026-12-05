import { timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import spec from '../../../packages/contracts/public-v1.openapi.json'
import specV2 from '../../../packages/contracts/public-v2.openapi.json'

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
}

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function authorizeApiDocs(request: Request): Response | null {
  const user = process.env.CMS_API_DOCS_BASIC_USER
  const password = process.env.CMS_API_DOCS_BASIC_PASSWORD
  if (process.env.CMS_API_DOCS_ENABLED !== 'true' || !user || !password) {
    return new Response(null, { status: 404, headers })
  }
  const value = request.headers.get('authorization') ?? ''
  if (value.startsWith('Basic ')) {
    try {
      const credentials = Buffer.from(value.slice(6), 'base64').toString('utf8')
      const separator = credentials.indexOf(':')
      if (separator !== -1 && equal(credentials.slice(0, separator), user) && equal(credentials.slice(separator + 1), password)) return null
    } catch { /* Invalid credentials receive the same challenge. */ }
  }
  return new Response(null, {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Illapa API docs", charset="UTF-8"' },
  })
}

export function apiDocsPage(request: Request): Response {
  const denied = authorizeApiDocs(request)
  if (denied) return denied
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Illapa public API</title><link rel="stylesheet" href="/api-docs/assets/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="/api-docs/assets/swagger-ui-bundle.js"></script><script>SwaggerUIBundle({urls:[{url:'/api-docs/openapi.json',name:'Público v1 (congelado)'},{url:'/api-docs/openapi-v2.json',name:'Público v2 (páginas unificadas)'}],dom_id:'#swagger-ui',deepLinking:false,tryItOutEnabled:false,supportedSubmitMethods:[],displayRequestDuration:true})</script></body></html>`
  return new Response(html, {
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  })
}

export function apiDocsSpec(request: Request): Response {
  const denied = authorizeApiDocs(request)
  if (denied) return denied
  return Response.json(spec, { headers })
}

/** ADR-007 §2.8: the additive v2 contract, served with the same protection as v1. */
export function apiDocsSpecV2(request: Request): Response {
  const denied = authorizeApiDocs(request)
  if (denied) return denied
  return Response.json(specV2, { headers })
}

export async function apiDocsAsset(request: Request, asset: string): Promise<Response> {
  const denied = authorizeApiDocs(request)
  if (denied) return denied
  if (asset !== 'swagger-ui.css' && asset !== 'swagger-ui-bundle.js') return new Response(null, { status: 404, headers })
  const location = join(process.cwd(), 'node_modules', 'swagger-ui-dist', asset)
  const bytes = await readFile(location)
  return new Response(bytes, {
    headers: {
      ...headers,
      'Content-Type': asset.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8',
    },
  })
}
