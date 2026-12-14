import { getPaths } from '../../lib/cms'
import { markets } from '../../lib/sites'

export const dynamic = 'force-dynamic'
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sitemap de los mercados que sirve esta web: las rutas publicadas que entrega el CMS, con la dirección pública de cada sitio. */
export async function GET() {
  const sites = await Promise.all(markets.map(market => getPaths(market.siteId).catch(() => null)))
  const urls = sites.flatMap(site => site ? site.paths.map(entry =>
    `<url><loc>${escape(site.url.replace(/\/+$/, '') + entry.path)}</loc><lastmod>${escape(entry.updatedAt)}</lastmod></url>`) : [])
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } })
}
