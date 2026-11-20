/** Router contract v1: ASCII paths, lowercase, hyphen separators, trailing slash.
 * Percent encoding is deliberately unsupported (including equivalent encodings).
 */
export function normalizePathname(value: unknown): string {
  if (typeof value !== 'string' || value.length > 240 || !value.startsWith('/') ||
    value.startsWith('//') || /[^a-zA-Z0-9/_\-.]/.test(value)) {
    throw new Error('Use una ruta relativa, sin dominio, espacios, codificación, query ni fragmento.')
  }
  const segments = value.toLowerCase().split('/').filter(Boolean)
  if (segments.some(part => part === '.' || part === '..' || !/^[a-z0-9_][a-z0-9_.-]*$/.test(part))) {
    throw new Error('La ruta contiene segmentos no permitidos.')
  }
  if (segments.length && (['admin', 'api', '_next', '_vercel', 'robots.txt', 'sitemap.xml', 'favicon.ico'].includes(segments[0]) || segments[0].startsWith('sitemap'))) {
    throw new Error('La ruta está reservada para el sistema.')
  }
  const normalized = segments.length ? '/' + segments.map(part => part.replace(/_/g, '-').replace(/-+/g, '-')).join('/') + '/' : '/'
  if (normalized.length > 240 || normalized.split('/').some(part => part.startsWith('-'))) throw new Error('La ruta normalizada no es válida o supera 240 caracteres.')
  return normalized
}
