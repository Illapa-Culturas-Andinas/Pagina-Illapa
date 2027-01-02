/**
 * Worker de Cloudflare que atiende el dominio de las imágenes cuando el servidor no puede hacerlo (docs/OPERACION.md,
 * «Dominio de las imágenes con Cloudflare»). Solo lee: pide cada imagen al CMS, que la toma del servicio por la
 * red interna, y Cloudflare la guarda cerca del visitante. No tiene claves.
 */
const origin = 'https://cms.illapa.com/imagenes'
const address = /^\/[a-z]{2}\/(?:[a-z0-9-]{1,200}-)?[0-9a-f]{16}(?:-[1-9]x[1-9])?-[1-9][0-9]{1,3}\.webp$/

const refuse = status => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405)
    const { pathname } = new URL(request.url)
    if (!address.test(pathname)) return refuse(404)
    const image = await fetch(origin + pathname, { method: request.method, cf: { cacheEverything: true } })
    if (image.status !== 200) return refuse(image.status === 404 ? 404 : 502)
    const headers = new Headers({
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
    })
    const length = image.headers.get('Content-Length')
    if (length) headers.set('Content-Length', length)
    return new Response(image.body, { headers })
  },
}
