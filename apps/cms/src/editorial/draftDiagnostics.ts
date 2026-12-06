import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { activeSiteKey } from './activeSite'
import { preauthenticate, requireEditorialIdentity, transactionDB } from './authority.ts'
import { readAuthority } from '../access/permissions'
import { effectiveSections, type DB } from './composition/store.ts'
import { authorizeReferences, type Reference } from './content.ts'
import { verifiesFingerprint } from './fingerprint.ts'
import { withinDeadline } from '../public/deadline.ts'
import { diagnosePageContent } from './draftDiagnosticsProjection.ts'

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
const unavailable = () => failure('Sin permiso para consultar este diagnóstico o el sitio está archivado.', 403)

/** Bounds distinct reference checks and elapsed time for one diagnostic request. */
export const diagnosticLookups = 400
function diagnosticBudget(deadline: number) {
  let lookups = 0
  return () => {
    if (++lookups > diagnosticLookups) failure('La página supera el límite de referencias del diagnóstico.', 409)
    if (Date.now() >= deadline) failure('El diagnóstico superó el tiempo disponible.', 503)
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
  fingerprint_algorithm: string
}

function query(req: PayloadRequest) {
  const params = new URL(req.url || '', 'http://localhost').searchParams
  if ([...params.keys()].some(key => !['siteId', 'id', 'version'].includes(key)) ||
    ['siteId', 'id', 'version'].some(key => params.getAll(key).length !== 1)) failure('Solicitud de diagnóstico inválida.', 400)
  const siteId = params.get('siteId') ?? ''
  const id = params.get('id') ?? ''
  const version = params.get('version') ?? ''
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(siteId) || !/^[1-9]\d*$/.test(id) || !/^[1-9]\d*$/.test(version)) {
    failure('Solicitud de diagnóstico inválida.', 400)
  }
  return { siteId, id, version }
}

/** The response is bounded even when one lookup never settles. */
export async function draftDiagnostics(req: PayloadRequest, deadlineMs = 15000): Promise<Response> {
  const deadline = Date.now() + deadlineMs
  try {
    return await withinDeadline(buildDiagnostics(req, deadline), deadline)
  } catch {
    // buildDiagnostics answers every failure itself: only the deadline reaches here.
    return response({ errors: [{ message: 'No se pudo generar el diagnóstico editorial.' }] }, 503)
  }
}

/** Authenticated publication diagnostics for the exact ledger version. This
 * never accepts editor-supplied HTML or page content and returns no render DTO.
 * Authority is checked again immediately before answering; a revocation that
 * commits after that check applies to the next request.
 */
async function buildDiagnostics(req: PayloadRequest, deadline: number): Promise<Response> {
  // Work abandoned by the response stops before its next statement.
  const inTime = () => { if (Date.now() >= deadline) failure('El diagnóstico superó el tiempo disponible.', 503) }
  try {
    await preauthenticate(req)
    inTime()
    const { siteId, id, version } = query(req)
    const preference = activeSiteKey(req.headers.get('cookie'))
    if (preference && preference !== siteId) unavailable()
    const authorize = async () => {
      const authorized = await readAuthority(req, (db, actor) => db.execute<Resource>(sql`SELECT s.id AS site,s.site_id AS site_key,s.status,
        r.document_id,r.version_id,r.state,v.content_hash
        FROM sites s
        JOIN editorial_resources r ON r.site_id=s.id AND r.collection='pages' AND r.document_id=${id}
        JOIN editorial_revisions v ON v.collection=r.collection AND v.document_id=r.document_id
          AND v.version_id=r.version_id AND v.site_id=r.site_id
        WHERE s.site_id=${siteId} AND illapa_has_site_capability(${actor}, s.id, 'pages.read') LIMIT 1`))
      const resource = authorized.rows[0]
      if (!resource || resource.status === 'archived') unavailable()
      if (resource.version_id !== version) failure('La versión guardada cambió. Recargue el documento antes de consultar el diagnóstico.', 409)
      return resource
    }
    const resource = await authorize()
    inTime()
    const budget = diagnosticBudget(deadline)
    const configured: unknown = req.payload.collections.pages.config.custom?.illapaEditorial?.contentFields
    if (!Array.isArray(configured) || !configured.every(field => typeof field === 'string')) failure('Configuración de diagnóstico no disponible.', 503)
    const fields = configured as readonly string[]
    const schema = req.payload.collections.pages.config.fields.filter(field => 'name' in field && fields.includes(field.name))
    const saved = await req.payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, limit: 1,
      where: { and: [{ parent: { equals: id } }, { id: { equals: version } }] } })
    inTime()
    const snapshot = saved.docs[0]?.version
    if (!saved.docs[0] || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) ||
      !verifiesFingerprint(snapshot, fields, resource.site, resource)) {
      failure('La versión guardada no supera la verificación de integridad.', 409)
    }
    const content = Object.fromEntries(fields.map(key => [key, Reflect.get(snapshot, key)]))

    // authorizeReferences is the same publication check used by the workflow.
    // The transaction is read-only and always rolled back after diagnosis.
    const transactionID = await req.payload.db.beginTransaction({ isolationLevel: 'read committed' })
    if (transactionID == null) throw new APIError('No se pudo iniciar la comprobación editorial.', 503)
    const activeTransaction: string | number = transactionID
    const previousTransaction = await req.transactionID
    req.transactionID = activeTransaction
    let diagnostics
    try {
      const effective = await effectiveSections(await transactionDB(req) as unknown as DB, id, content.template, content.sections)
      diagnostics = await diagnosePageContent(schema, content, {
        authorize: async (reference: Reference) => {
          budget()
          await authorizeReferences(req, [reference], resource.site, 'pages', id, true, true)
        },
        withdrawn: async (reference: Reference) => {
          budget()
          const result = await req.payload.db.pool.query(`SELECT 1 FROM media_withdrawals w
            JOIN media m ON m.id=w.media_id WHERE w.media_id=$1 AND m.site_id=$2 LIMIT 1`, [reference.id, resource.site])
          return result.rows.length > 0
        },
        route: async pathname => {
          inTime()
          const result = await req.payload.db.pool.query<{ taken: boolean | null; published: string | null }>(`SELECT
            bool_or(pathname=$2 AND NOT (collection='pages' AND document_id=$3)) AS taken,
            max(pathname) FILTER (WHERE collection='pages' AND document_id=$3 AND state='published') AS published
            FROM route_claims WHERE site_id=$1
              AND (pathname=$2 OR (collection='pages' AND document_id=$3 AND state='published'))`, [resource.site, pathname, id])
          return { taken: result.rows[0]?.taken === true, published: result.rows[0]?.published ?? null }
        },
      }, effective)
    } finally {
      await req.payload.db.rollbackTransaction(activeTransaction)
      req.transactionID = previousTransaction ?? undefined
    }
    inTime()
    // Membership, user lock, site status and saved version may have changed while
    // content was read: nothing is returned unless they still hold now.
    const current = await authorize()
    return response({
      siteId: current.site_key, id: current.document_id, collection: 'pages',
      version: current.version_id, state: current.state, diagnostics,
    })
  } catch (error) {
    if (error instanceof APIError) {
      const status = error.status
      const message = [400, 409, 503].includes(status) ? error.message : 'Sin permiso para consultar este diagnóstico o el sitio está archivado.'
      return response({ errors: [{ message }] }, status)
    }
    req.payload.logger.error({ event: 'draft_diagnostics_failed' }, 'No se pudo generar el diagnóstico editorial')
    return response({ errors: [{ message: 'No se pudo generar el diagnóstico editorial.' }] }, 503)
  }
}
