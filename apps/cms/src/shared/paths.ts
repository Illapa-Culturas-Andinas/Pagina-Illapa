/** Rutas públicas: se derivan siempre en el servidor, nunca se escriben a mano. */

/** Largo de un slug sacado del título y de uno escrito a mano o traído del sitio anterior, que se respeta entero. */
const titleSlugLength = 80
const writtenSlugLength = 200

const slugOf = (value: string, length: number) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, length)
    .replace(/-+$/, '')

export const slugify = (value: string) => slugOf(value, titleSlugLength)

/** El slug ya escrito tal cual; si no lo hay, uno corto a partir del título. */
export const slugFrom = (written: string | null | undefined, title: string | null | undefined) =>
  written ? slugOf(written, writtenSlugLength) : slugify(title ?? '')

/** Primer segmento que la web reserva para sí misma. */
export const reservedSegments = [
  'api',
  'preview',
  '_next',
  'es',
  'pt',
  'en',
  'admin',
  'robots.txt',
  'sitemap.xml',
  'favicon.ico',
]

/** `/` para la portada; si no, ruta de la categoría + slug, siempre con barra final. */
export function pagePath(page: { home?: boolean | null; slug?: string | null }, categoryPath: string | null): string {
  if (page.home) return '/'
  const base = categoryPath && categoryPath !== '/' ? categoryPath.replace(/\/+$/, '') : ''
  return `${base}/${page.slug}/`
}

export function categoryPath(slug: string, parentPath: string | null): string {
  return `${parentPath ? parentPath.replace(/\/+$/, '') : ''}/${slug}/`
}

/** Normaliza la ruta que pide la web: barra inicial y final, sin segmentos vacíos ni `..`. */
export function normalizePath(value: string): string | null {
  if (value.length > 300 || /[\\\u0000-\u001f]/.test(value)) return null
  const segments = value.split('/').filter(Boolean)
  if (segments.some(segment => segment === '.' || segment === '..' || !/^[a-z0-9-]+$/.test(segment))) return null
  return segments.length ? `/${segments.join('/')}/` : '/'
}

/**
 * Origen de una redirección. A diferencia de las rutas propias, admite lo que traían las
 * direcciones del sitio anterior (mayúsculas, puntos, extensiones como `.pdf`) y también una
 * dirección completa, de la que solo se toma la ruta. Las letras con acento se guardan como las
 * envía el navegador (`ç` → `%C3%A7`), para que coincidan escritas de una forma u otra. Siempre
 * con barra final.
 */
export function redirectSource(value: string): string | null {
  let path = value.trim().normalize('NFC')
  if (path.length > 600 || /[\\\u0000-\u001f\p{Surrogate}]/u.test(path)) return null
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname
    } catch {
      return null
    }
  }
  const segments = path
    .split(/[?#]/)[0]
    .replace(/%[0-9a-f]{2}/gi, code => code.toUpperCase())
    .replace(/[^\s\u0000-\u007f]+/g, encodeURIComponent)
    .split('/')
    .filter(Boolean)
  if (segments.some(segment => segment === '.' || segment === '..' || !/^[A-Za-z0-9._~%@+,()-]+$/.test(segment))) {
    return null
  }
  return segments.length ? `/${segments.join('/')}/` : '/'
}

/** Destino de una redirección: una ruta de este sitio o una dirección completa (otro dominio). */
export function redirectTarget(value: string): string | null {
  const target = value.trim()
  if (!/^https?:\/\//i.test(target)) return normalizePath(target)
  try {
    return target.length <= 600 ? new URL(target).toString() : null
  } catch {
    return null
  }
}

/** Página de un listado pedida en la dirección (`?page=2`): un entero positivo, 1 por defecto. */
export function pageNumber(value: unknown): number {
  const page = Number(value)
  return Number.isSafeInteger(page) && page >= 1 && page <= 10_000 ? page : 1
}
