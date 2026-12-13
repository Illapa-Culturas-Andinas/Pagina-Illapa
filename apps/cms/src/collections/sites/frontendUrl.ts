/** HU-00 (RF-03, RF-03b) · Hooks de la «URL del frontend» de un sitio.
 *
 * `verifyFrontendUrl` (beforeOperation) consulta la web antes de que la
 * operación bloquee `illapa_authority_guard`: el control de acceso de Payload
 * retiene esa fila hasta el final de la transacción y una web lenta detendría
 * hasta 5 s las demás escrituras con autoridad. Por eso el permiso, el `siteId`
 * y la URL guardada se leen aquí en una transacción propia y breve.
 *
 * `guardFrontendUrl` (beforeChange) revalida dentro de la transacción de la
 * escritura: solo acepta un cambio de URL comprobado en esta misma petición
 * (vínculo por `req`), y atestigua al actor para el trigger de auditoría
 * (migración 20261210_010000_site_frontend_url).
 *
 * «La URL cambia» compara el origen normalizado con el guardado. Sin
 * `frontendUrl` en los datos, o con el mismo valor, no se hace nada: una web
 * caída no impide editar otros datos del sitio. Vaciar no consulta la web.
 *
 * HU-01 (RF-04): la comprobación devuelve la ruta base que la web declara para
 * el sitio y `guardFrontendUrl` la escribe en `frontendBasePath` en la misma
 * escritura que la URL. Ese campo nunca se toma del cliente: se conserva el
 * guardado, se sustituye por el comprobado o se vacía con la URL. Un sitio con
 * URL pero sin ruta base (registrado antes de HU-01) cuenta como cambio en
 * `verifyFrontendUrl`: al guardar la misma URL se vuelve a comprobar la web y,
 * si falla, se rechaza con el motivo. Editar otros datos sin enviar la URL no
 * comprueba nada.
 */
import { sql } from '@payloadcms/db-postgres'
import {
  APIError, ValidationError,
  type CollectionBeforeChangeHook, type CollectionBeforeOperationHook, type PayloadRequest,
} from 'payload'
import { readAuthorityDetached, requireGlobalCapability } from '../../access/permissions.ts'
import { currentActor, lockAuthority } from '../../editorial/authority.ts'
import { normalizeFrontendOrigin, verifyFrontend } from '../../operations/frontendIdentity.ts'
import { attestAuthorityActor } from '../../operations/identityAttestation.ts'

type Verified = { siteId: string; origin: string; basePath: string }
/** Comprobaciones superadas en esta petición. Nunca sale de este módulo. */
const verified = new WeakMap<PayloadRequest, Verified>()

const invalid = (message: string) => new ValidationError({ collection: 'sites', errors: [{ path: 'frontendUrl', message }] })
const sessionRequired = () => new APIError('Cambiar la URL del frontend requiere una sesión con el permiso de gestión de sitios.', 403)

/** `null` si se pide vaciar; el origen normalizado; o el rechazo por formato. */
function requestedOrigin(value: unknown): string | null {
  if (value === null || typeof value === 'string' && value.trim() === '') return null
  const result = normalizeFrontendOrigin(value)
  if (!result.ok) throw invalid(result.message)
  return result.origin
}

export const verifyFrontendUrl: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'create' && operation !== 'update') return args
  const data: unknown = Reflect.get(args, 'data')
  if (!data || typeof data !== 'object' || Reflect.get(data, 'frontendUrl') === undefined) return args
  verified.delete(req)
  const id: unknown = Reflect.get(args, 'id')
  if (operation === 'update' && (id === undefined || id === null)) {
    throw new APIError('La URL del frontend se cambia desde la ficha de cada sitio, no en una edición masiva.', 400)
  }
  const origin = requestedOrigin(Reflect.get(data, 'frontendUrl'))
  // Vaciar no consulta la web. Sin sesión no hay a quién comprobar el permiso:
  // `guardFrontendUrl` rechazará el cambio por no venir comprobado.
  if (origin === null || !req.user) return args

  const current = await readAuthorityDetached(req, async (db, actor) => {
    const { rows: [permission] } = await db.execute<{ allowed: boolean }>(sql`SELECT illapa_has_global_capability(${actor}, 'sites.manage') AS allowed`)
    if (permission?.allowed !== true) throw new APIError('Permiso global requerido', 403)
    if (operation === 'create') return { siteId: Reflect.get(data, 'siteId') as unknown, frontendUrl: null, basePath: null }
    const site = Number(id)
    if (!Number.isSafeInteger(site)) return null
    const { rows: [row] } = await db.execute<{ site_id: string; frontend_url: string | null; frontend_base_path: string | null }>(
      sql`SELECT site_id, frontend_url, frontend_base_path FROM sites WHERE id = ${site}`)
    return row ? { siteId: row.site_id as unknown, frontendUrl: row.frontend_url, basePath: row.frontend_base_path } : null
  })
  // Sitio inexistente o alta sin identificador: lo rechazan Payload y la validación del campo.
  // La misma URL con su ruta base ya guardada no es un cambio.
  if (!current || typeof current.siteId !== 'string' || current.frontendUrl === origin && current.basePath !== null) return args

  const result = await verifyFrontend(origin, current.siteId)
  if (!result.ok) throw invalid(result.message)
  verified.set(req, { siteId: current.siteId, origin: result.origin, basePath: result.basePath })
  return args
}

export const guardFrontendUrl: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  if (data.frontendUrl === undefined) {
    // La ruta base no se edita: sin cambio de URL se conserva la guardada.
    if (!('frontendBasePath' in data)) return data
    const rest = { ...data }
    delete rest.frontendBasePath
    return rest
  }
  const next = requestedOrigin(data.frontendUrl)
  const stored: unknown = operation === 'update' ? originalDoc?.frontendUrl : null
  const previous = typeof stored === 'string' && stored ? stored : null
  const storedBase: unknown = operation === 'update' ? originalDoc?.frontendBasePath : null
  const previousBase = previous !== null && typeof storedBase === 'string' && storedBase ? storedBase : null
  const proof = verified.get(req)
  verified.delete(req)
  const siteId: unknown = operation === 'create' ? data.siteId : originalDoc?.siteId
  const proven = proof && proof.origin === next && proof.siteId === siteId ? proof : null
  // Misma URL: solo hay algo que escribir si falta la ruta base y la web se acaba
  // de comprobar. Payload entrega aquí el documento completo, así que la misma
  // URL sin comprobación es lo normal al editar otros datos del sitio.
  if (next === previous && (previousBase !== null || !proven)) return { ...data, frontendUrl: next, frontendBasePath: previousBase }

  if (next !== null && !proven) {
    throw new APIError('La URL del frontend solo se guarda después de comprobar la web en esa misma operación. Cámbiela desde la ficha del sitio.', 400)
  }
  if (!req.user) throw sessionRequired()
  const db = await lockAuthority(req)
  const actor = await currentActor(req)
  await requireGlobalCapability(req, 'sites.manage')
  await attestAuthorityActor(db, actor.id)
  return { ...data, frontendUrl: next, frontendBasePath: proven?.basePath ?? null }
}
