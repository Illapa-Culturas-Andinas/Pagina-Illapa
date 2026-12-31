import { newNonce, originOf, scriptSource, withPolicy } from '@platform/kernel/csp'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Política de contenido del panel. Se calcula en ejecución porque depende del entorno: el
 * navegador del panel habla con la API (consultas, reclamaciones, asistente) y enmarca la vista
 * previa de las webs. Los guiones en línea solo se ejecutan con el nonce de esta respuesta.
 */
export function proxy(request: NextRequest) {
  const nonce = newNonce()
  const development = process.env.NODE_ENV === 'development'
  const api = originOf(process.env.API_PUBLIC_URL)
  const images = originOf(process.env.IMAGES_PUBLIC_URL)
  // Las webs conocidas al desplegar; un sitio creado después en el panel entra por `https:`.
  const webs = [process.env.WEB_URL_EN, process.env.WEB_URL_ES, process.env.WEB_URL_PT].map(originOf).filter(Boolean)
  const policy = [
    "default-src 'self'",
    scriptSource(nonce, development),
    // El panel de Payload posiciona sus elementos con atributos de estilo.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${images ?? ''}`,
    "font-src 'self' data:",
    `connect-src 'self' ${api ?? ''}`,
    `frame-src 'self' https: ${webs.join(' ')}`,
    "worker-src 'self' blob:",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
  const response = NextResponse.next({ request: { headers: withPolicy(request.headers, policy) } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

// Solo las páginas: la API responde datos y los archivos subidos llevan su propia política (next.config.ts).
export const config = { matcher: ['/((?!api/|imagenes/|_next/static|_next/image).*)'] }
