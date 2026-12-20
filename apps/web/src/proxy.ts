import { newNonce, originOf, scriptSource, withPolicy } from '@platform/kernel/csp'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Cabeceras de seguridad de todas las respuestas. Se calculan en ejecución porque dependen
 * del entorno: de dónde vienen las imágenes (CMS), con quién habla el navegador (API) y
 * quién puede enmarcar la vista previa (solo el panel del CMS).
 *
 * Guiones y estilos en línea solo se ejecutan con el nonce de esta respuesta: Next lo lee de la
 * cabecera de la petición y lo pone en los suyos. Por eso las páginas se renderizan en cada petición.
 */
export function proxy(request: NextRequest) {
  const nonce = newNonce()
  // En desarrollo la recarga en caliente inserta estilos sin nonce.
  const development = process.env.NODE_ENV === 'development'
  const cms = originOf(process.env.CMS_PUBLIC_URL) ?? originOf(process.env.CMS_BASE_URL)
  const api = originOf(process.env.API_PUBLIC_URL)
  const preview = request.nextUrl.pathname.startsWith('/preview')
  const policy = [
    "default-src 'self'",
    // Las fotos de autor y los iconos de valoración de las reseñas se cargan de su fuente: no se pueden copiar.
    `img-src 'self' data: ${cms ?? ''} https://*.googleusercontent.com https://*.tripadvisor.com https://*.tacdn.com`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    scriptSource(nonce, development),
    "font-src 'self'",
    `connect-src 'self' ${api ?? ''}`,
    'frame-src https://www.openstreetmap.org https://www.youtube-nocookie.com https://player.vimeo.com',
    "form-action 'self' https://wa.me",
    "base-uri 'self'",
    "object-src 'none'",
    `frame-ancestors ${preview && cms ? cms : "'none'"}`,
  ].join('; ')
  const response = NextResponse.next({ request: { headers: withPolicy(request.headers, policy) } })
  response.headers.set('Content-Security-Policy', policy)
  // Servido por HTTPS (directo o tras el proxy), el navegador ya no vuelve a pedirlo por HTTP.
  if (request.headers.get('x-forwarded-proto') === 'https' || request.nextUrl.protocol === 'https:') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', preview ? 'no-referrer' : 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (preview) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Cache-Control', 'no-store')
  }
  return response
}

export const config = { matcher: ['/((?!_next/static|_next/image|icon.svg).*)'] }
