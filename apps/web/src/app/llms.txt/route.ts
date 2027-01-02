import { getSite } from '../../lib/cms'
import { llmsText } from '../../lib/llms'

export const dynamic = 'force-dynamic'

/** Resumen del sitio para los asistentes de IA. Como el robots.txt, cerrado hasta que se apruebe la indexación. */
export async function GET() {
  const open = process.env.SITE_INDEXABLE === 'true' && process.env.ALLOW_AI_CRAWLERS !== 'false'
  const site = open ? await getSite().catch(() => null) : null
  if (!site) return new Response(null, { status: 404 })
  return new Response(llmsText(site), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  })
}
