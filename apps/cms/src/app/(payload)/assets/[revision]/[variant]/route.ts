import { getPayload } from 'payload'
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
  const { rows } = await payload.db.pool.query<{ manifest: Manifest }>(`SELECT m.manifest FROM available_media m JOIN sites s ON s.id=m.site_id
    JOIN site_memberships g ON g.site_id=s.id JOIN users u ON u.id=g.user_id
    WHERE m.revision=$1 AND u.id=$2 AND (u.lock_until IS NULL OR u.lock_until<=now())
    AND ((m.state='published' AND s.status='active') OR ($3 AND m.state IN ('draft','in-review','approved')
      AND g.role IN ('editor','reviewer','publisher') AND s.status<>'archived')) LIMIT 1`, [revision,user.id,preview])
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
