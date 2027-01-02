import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, Payload } from 'payload'
import { apiAccess, idOf } from './access.ts'
import { panelApi } from './platform.ts'

/**
 * Las claves que un programador creó para sí dejan de valer cuando él deja de poder crearlas: si se elimina
 * su cuenta, cambia de área o su área ya no usa la API. No bloquea a quien guarda: se pide a la API después,
 * con el cambio ya confirmado en la base, y se reintenta.
 */
type Id = number | string
type Person = { id: Id; role?: unknown; area?: unknown }

const afterCommitMs = 400
const attempts = 3
const pauseMs = 1500
const timeoutMs = 10_000

const later = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function revoke(payload: Payload, owner: Id) {
  const api = panelApi({ id: 'cms', role: 'admin' })
  if (!api) return
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const { response } = await api.DELETE('/v1/keys/of/{owner}', {
        params: { path: { owner: String(owner) } },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.status === 204) return
    } catch {
      /* la API no respondió a tiempo: se reintenta */
    }
    if (attempt < attempts) await later(pauseMs)
  }
  payload.logger.error(`[api] No se anularon las claves de la cuenta ${owner}: anúlelas en «Claves de API».`)
}

/** Anula las claves de esas cuentas si, tal como quedaron guardadas, ya no pueden usar la API. */
export async function revokeLostKeys(payload: Payload, ids: Id[]) {
  await later(afterCommitMs)
  for (const id of ids) {
    const person = await payload.findByID({
      collection: 'users',
      id,
      depth: 1,
      overrideAccess: true,
      disableErrors: true,
    })
    if (!apiAccess(person)) await revoke(payload, id)
  }
}

const inBackground = (payload: Payload, work: Promise<void>) =>
  void work.catch(err => payload.logger.error({ err, msg: '[api] no se pudieron revisar las claves' }))

/** En las cuentas: al cambiar de área o de rol. */
export const revokeKeysOnUserChange: CollectionAfterChangeHook<Person> = ({ doc, previousDoc, operation, req }) => {
  const moved = idOf(doc.area) !== idOf(previousDoc?.area) || doc.role !== previousDoc?.role
  if (operation === 'update' && moved) inBackground(req.payload, revokeLostKeys(req.payload, [doc.id]))
}

/** En las cuentas: al eliminarlas. */
export const revokeKeysOnUserDelete: CollectionAfterDeleteHook<Person> = ({ id, req }) =>
  inBackground(req.payload, revokeLostKeys(req.payload, [id]))

/** En las áreas: si sus personas dejan de ser programadores. */
export const revokeKeysOnAreaChange: CollectionAfterChangeHook<{ id: Id; usesApi?: unknown }> = async args => {
  const { doc, previousDoc, req } = args
  if (doc.usesApi || !previousDoc?.usesApi) return
  const { docs } = await req.payload.find({
    collection: 'users',
    where: { area: { equals: doc.id } },
    req,
    overrideAccess: true,
    depth: 0,
    pagination: false,
    select: { role: true },
  })
  const ids = docs.map(({ id }) => id)
  inBackground(req.payload, revokeLostKeys(req.payload, ids))
}
