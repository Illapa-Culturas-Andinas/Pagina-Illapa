/** Rutas públicas: se derivan siempre en el servidor, nunca se escriben a mano. */

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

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
