import { newNonce, originOf, scriptSource, withPolicy } from '@platform/kernel/csp'
import { clientKey, FixedWindowLimiter, trustedProxyHops } from '@platform/kernel/rate-limit'
import { NextResponse, type NextRequest } from 'next/server'
import { turnstileKey } from './lib/site'

/**
 * Páginas por visitante y minuto. Cada página nueva es una lectura del CMS y de su base: sin tope,
 * un robot que inventa direcciones la carga sin límite. Los archivos estáticos no pasan por aquí.
 */
const pagesPerMinute = Math.max(1, Number(process.env.WEB_RATE_LIMIT ?? 300) || 300)
const visitors = new FixedWindowLimiter({ limit: pagesPerMinute, capacity: 50_000 })

/** Google Analytics, Tag Manager y Clarity: adónde envían la medición cuando el visitante la acepta. */
const googleMeasurement = 'https://*.google-analytics.com https://*.googletagmanager.com'
const clarity = 'https://*.clarity.ms https://c.bing.com'

/**
 * Cabeceras de seguridad de todas las respuestas. Se calculan en ejecución porque dependen
 * del entorno: de dónde vienen las imágenes (CMS), con quién habla el navegador (API) y
 * quién puede enmarcar la vista previa (solo el panel del CMS).
 *
 * Guiones y estilos en línea solo se ejecutan con el nonce de esta respuesta: Next lo lee de la
 * cabecera de la petición y lo pone en los suyos. Por eso las páginas se renderizan en cada petición.
 */
export function proxy(request: NextRequest) {
  if (!visitors.allow(clientKey(request.headers, trustedProxyHops(process.env.TRUSTED_PROXY_HOPS)))) {
    return new NextResponse('Too many requests', {
      status: 429,
      headers: { 'Retry-After': '60', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    })
  }
  const nonce = newNonce()
  // En desarrollo la recarga en caliente inserta estilos sin nonce.
  const development = process.env.NODE_ENV === 'development'
  const cms = originOf(process.env.CMS_PUBLIC_URL) ?? originOf(process.env.CMS_BASE_URL)
  const api = originOf(process.env.API_PUBLIC_URL)
  // Orígenes externos de imágenes que el CMS puede indicar (IMAGE_SOURCES, separados por comas).
  const imageSources = (process.env.IMAGE_SOURCES ?? '').split(',').flatMap(value => originOf(value.trim()) ?? [])
  const preview = request.nextUrl.pathname.startsWith('/preview')
  const policy = [
    "default-src 'self'",
    // Las fotos de autor y los iconos de valoración de las reseñas se cargan de su fuente: no se pueden copiar.
    `img-src 'self' data: ${cms ?? ''} ${imageSources.join(' ')} https://*.googleusercontent.com https://*.tripadvisor.com https://*.tacdn.com ${googleMeasurement} ${clarity}`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    scriptSource(nonce, development),
    "font-src 'self'",
    `connect-src 'self' ${api ?? ''} ${googleMeasurement} https://*.analytics.google.com ${clarity}`,
    `frame-src https://www.openstreetmap.org https://www.youtube-nocookie.com https://player.vimeo.com${turnstileKey() ? ' https://challenges.cloudflare.com' : ''}`,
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
