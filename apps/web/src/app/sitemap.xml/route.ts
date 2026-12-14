import { getPaths } from '../../lib/cms'

export const dynamic = 'force-dynamic'
const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sitemap de este sitio: las rutas publicadas que entrega el CMS, con su dirección pública. */
export async function GET() {
  const site = await getPaths().catch(() => null)
  const urls = (site?.paths ?? []).map(
    entry =>
      `<url><loc>${escape(site!.url.replace(/\/+$/, '') + entry.path)}</loc><lastmod>${escape(entry.updatedAt)}</lastmod></url>`,
  )
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } },
  )
}
