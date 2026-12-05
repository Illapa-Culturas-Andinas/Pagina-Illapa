import { createLocalReq, getPayload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { activeSiteKey } from '@/editorial/activeSite'
import { readAuthority } from '@/access/permissions'
import config from '@payload-config'
import { loadVariant, type Manifest, type Variant } from '@/media/storage'

export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ revision: string; variant: string }> }
async function download(request: Request, context: Context) {
  const { revision, variant } = await context.params
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': "default-src 'none'; sandbox" })
  const missing = () => new Response(null, { status: 404, headers })
  if (!/^[0-9a-f-]{36}$/.test(revision) || !['original', 'card', 'hero', 'document'].includes(variant)) return missing()
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user || user.collection !== 'users') return missing()
  const preview = new URL(request.url).searchParams.get('preview') === '1'
  const req = await createLocalReq({ user }, payload)
  const preference = activeSiteKey(request.headers.get('cookie'))
  const { rows } = await readAuthority(req, (db, id) => db.execute<{ manifest: Manifest }>(sql`
    SELECT m.manifest FROM available_media m JOIN sites s ON s.id = m.site_id
    WHERE m.revision = ${revision} AND illapa_has_site_capability(${id}, s.id, 'media.read')
    AND (${preference}::text IS NULL OR s.site_id = ${preference})
    AND ((m.state = 'published' AND s.status = 'active') OR
      (${preview} AND m.state IN ('draft', 'in-review', 'approved') AND s.status <> 'archived')) LIMIT 1`))
  const hash = rows[0]?.manifest[variant as Variant]
  if (!hash) return missing()
  let bytes: Buffer
  try { bytes = await loadVariant(hash) } catch {
    payload.logger.error({ event: 'media_variant_unavailable', revision, variant }, 'Private media unavailable')
    return new Response(null, { status: 503, headers })
  }
  headers.set('Content-Type', variant === 'document' ? 'application/pdf' : 'image/webp')
  headers.set('Content-Disposition', variant === 'document' ? 'attachment; filename="document.pdf"' : 'inline')
  headers.set('Content-Length', String(bytes.length))
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), { headers })
}

export { download as GET, download as HEAD }
