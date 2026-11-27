import { APIError, type CollectionSlug, type PayloadRequest } from 'payload'
import { preauthenticate, requireEditorialIdentity } from './authority.ts'
import { fingerprint } from './workflow.ts'
import { withinDeadline } from '../public/deadline.ts'
import { contentTypes } from '../collections/content/fieldGroups.ts'
import { projectPageSections, UnsupportedPreviewContent, type PreviewMedia, type PreviewReference } from './pagePreviewProjection.ts'
import type { PagePreviewLink } from './pagePreviewContract.ts'

const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Referrer-Policy': 'no-referrer',
  'Vary': 'Cookie, Authorization',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}
const response = (body: unknown, status = 200) => Response.json(body, { status, headers })
const failure = (message: string, status: number): never => { throw new APIError(message, status) }
const unavailable = () => failure('Sin permiso para ver esta vista previa o el sitio está archivado.', 403)
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Bounds distinct lookups and elapsed time for one preview request. */
export const previewLookups = 400
function previewBudget(deadline: number) {
  let lookups = 0
  return () => {
    if (++lookups > previewLookups) failure('La página supera el límite de referencias de la vista previa.', 409)
    if (Date.now() >= deadline) failure('La vista previa superó el tiempo disponible.', 503)
  }
}

type Resource = {
  site: number
  site_key: string
  status: 'draft' | 'active' | 'archived'
  document_id: string
  version_id: string
  state: string
  content_hash: string
}

function query(req: PayloadRequest) {
  const params = new URL(req.url || '', 'http://localhost').searchParams
  if ([...params.keys()].some(key => !['siteId', 'id', 'version'].includes(key)) ||
    ['siteId', 'id', 'version'].some(key => params.getAll(key).length !== 1)) failure('Solicitud de vista previa inválida.', 400)
  const siteId = params.get('siteId') ?? ''
  const id = params.get('id') ?? ''
  const version = params.get('version') ?? ''
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(siteId) || !/^[1-9]\d*$/.test(id) || !/^[1-9]\d*$/.test(version)) {
    failure('Solicitud de vista previa inválida.', 400)
  }
  return { siteId, id, version }
}

/** The response is bounded even when one lookup never settles. */
export async function pagePreview(req: PayloadRequest, deadlineMs = 15000): Promise<Response> {
  const deadline = Date.now() + deadlineMs
  try {
    return await withinDeadline(buildPreview(req, deadline), deadline)
  } catch {
    // buildPreview answers every failure itself: only the deadline reaches here.
    return response({ errors: [{ message: 'No se pudo generar la vista previa.' }] }, 503)
  }
}

/** Authenticated structural preview of the exact ledger version. This is not a
 * public projection and never accepts editor-supplied HTML or page content.
 * Authority is checked again immediately before answering; a revocation that
 * commits after that check applies to the next request.
 */
async function buildPreview(req: PayloadRequest, deadline: number): Promise<Response> {
  // Work abandoned by the response stops before its next statement.
  const inTime = () => { if (Date.now() >= deadline) failure('La vista previa superó el tiempo disponible.', 503) }
  try {
    await preauthenticate(req)
    inTime()
    const actor = requireEditorialIdentity(req)
    const { siteId, id, version } = query(req)
    const authorize = async () => {
      const authorized = await req.payload.db.pool.query<Resource>(`SELECT s.id AS site,s.site_id AS site_key,s.status,
        r.document_id,r.version_id,r.state,v.content_hash
        FROM sites s JOIN site_memberships m ON m.site_id=s.id JOIN users u ON u.id=m.user_id
        JOIN editorial_resources r ON r.site_id=s.id AND r.collection='pages' AND r.document_id=$2
        JOIN editorial_revisions v ON v.collection=r.collection AND v.document_id=r.document_id
          AND v.version_id=r.version_id AND v.site_id=r.site_id
        WHERE s.site_id=$1 AND m.user_id=$3 AND m.role IN ('editor','reviewer','publisher')
          AND (u.lock_until IS NULL OR u.lock_until<=CURRENT_TIMESTAMP) LIMIT 1`, [siteId, id, actor])
      const resource = authorized.rows[0]
      if (!resource || resource.status === 'archived') unavailable()
      if (resource.version_id !== version) failure('La versión guardada cambió. Recargue el documento antes de consultar la preview.', 409)
      return resource
    }
    const resource = await authorize()
    inTime()
    const budget = previewBudget(deadline)
    const configured: unknown = req.payload.collections.pages.config.custom?.illapaEditorial?.contentFields
    if (!Array.isArray(configured) || !configured.every(field => typeof field === 'string')) failure('Configuración de preview no disponible.', 503)
    const fields = configured as readonly string[]
    const saved = await req.payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, limit: 1,
      where: { and: [{ parent: { equals: id } }, { id: { equals: version } }] } })
    inTime()
    const snapshot = saved.docs[0]?.version
    if (!saved.docs[0] || !record(snapshot) || fingerprint(snapshot, fields, resource.site) !== resource.content_hash) {
      failure('La versión guardada no supera la verificación de integridad.', 409)
    }

    const links = new Map<string, Promise<PagePreviewLink | null>>()
    const link = (reference: PreviewReference) => {
      const key = `${reference.collection}:${reference.id}`
      let pending = links.get(key)
      if (!pending) {
        pending = (async () => {
          budget()
          if (!(contentTypes as readonly string[]).includes(reference.collection)) return null
          const owned = await req.payload.db.pool.query<{ pathname: string | null }>(`SELECT c.pathname
            FROM editorial_resources r LEFT JOIN route_claims c ON c.site_id=r.site_id AND c.collection=r.collection
              AND c.document_id=r.document_id AND c.state='published'
            WHERE r.collection=$1 AND r.document_id=$2 AND r.site_id=$3 LIMIT 1`, [reference.collection, reference.id, resource.site])
          if (!owned.rows.length) return null
          // A denial or database failure must fail the preview, not look like a missing link.
          const doc = await req.payload.findByID({ collection: reference.collection as CollectionSlug, id: reference.id,
            req, overrideAccess: false, draft: true, depth: 0, disableErrors: true })
          if (!doc) return null
          const title = Reflect.get(doc, 'title')
          return { collection: reference.collection, id: reference.id,
            title: typeof title === 'string' && title.trim() ? title : `#${reference.id}`, pathname: owned.rows[0].pathname }
        })()
        links.set(key, pending)
      }
      return pending
    }
    const loaded = new Map<string, Promise<PreviewMedia | null>>()
    const media = (mediaId: string | null) => {
      if (!mediaId) return Promise.resolve(null)
      const pending = loaded.get(mediaId) ?? loadMedia(mediaId)
      loaded.set(mediaId, pending)
      return pending
    }
    const loadMedia = async (mediaId: string): Promise<PreviewMedia | null> => {
      budget()
      const result = await req.payload.db.pool.query<{
        title: string | null
        alt: string | null
        kind: string
        state: string
        revision: string
        manifest: unknown
        withdrawn: number | null
      }>(`SELECT l.title,l.alt,m.kind,m.state,m.revision,m.manifest,w.media_id AS withdrawn
        FROM media m JOIN sites s ON s.id=m.site_id
        LEFT JOIN media_locales l ON l._parent_id=m.id AND l._locale::text=s.primary_locale::text
        LEFT JOIN media_withdrawals w ON w.media_id=m.id
        WHERE m.id=$1 AND m.site_id=$2 LIMIT 1`, [mediaId, resource.site])
      const row = result.rows[0]
      if (!row) return null
      const title = row.title?.trim() || `Medio #${mediaId}`
      const alt = row.alt?.trim() || title
      const withdrawn = row.withdrawn !== null
      const deliverableState = row.state === 'published' ? resource.status === 'active'
        : ['draft', 'in-review', 'approved'].includes(row.state) && resource.status !== 'archived'
      const available = !withdrawn && row.kind === 'image' && deliverableState && /^[0-9a-f-]{36}$/.test(row.revision) &&
        record(row.manifest) && typeof row.manifest.card === 'string' && row.manifest.card.length > 0
      if (withdrawn) return { status: 'withdrawn', url: null, title, alt }
      if (!available) return { status: 'unavailable', url: null, title, alt }
      return { status: 'available', url: `/assets/${row.revision}/card?preview=1`, title, alt }
    }

    let sections
    try { sections = await projectPageSections(snapshot.sections, { link, media }) } catch (error) {
      if (error instanceof APIError) throw error
      if (!(error instanceof UnsupportedPreviewContent)) throw error
      failure('La versión guardada contiene bloques que no admiten preview estructural.', 409)
    }
    // Membership, user lock, site status and saved version may have changed while
    // content was read: nothing is returned unless they still hold now.
    const current = await authorize()
    return response({
      siteId: current.site_key, id: current.document_id, version: current.version_id, state: current.state,
      title: typeof snapshot.title === 'string' ? snapshot.title : `Página #${id}`,
      pageKind: typeof snapshot.pageKind === 'string' ? snapshot.pageKind : '', sections,
    })
  } catch (error) {
    if (error instanceof APIError) {
      const status = error.status
      const message = [400, 409, 503].includes(status) ? error.message : 'Sin permiso para ver esta vista previa o el sitio está archivado.'
      return response({ errors: [{ message }] }, status)
    }
    req.payload.logger.error({ event: 'page_preview_failed' }, 'No se pudo generar la vista previa estructural')
    return response({ errors: [{ message: 'No se pudo generar la vista previa.' }] }, 503)
  }
}
