import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { assertSameOrigin } from '../editorial/workspace'
import { attestAuthorityActor } from '../operations/identityAttestation'
import { writeAuthority } from './permissions'
import { requireAuthorityRecipient } from './separationOfDuties'

export function relationshipID(value: unknown): number | null {
  const id: unknown = value && typeof value === 'object' ? Reflect.get(value, 'id') : value
  const number = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : null
}

export async function authorizeGrant(req: PayloadRequest, target: unknown, site: unknown, role: unknown, existingRole?: unknown, revoke = false) {
  assertSameOrigin(req)
  const user = relationshipID(target)
  const siteId = relationshipID(site)
  const roleId = relationshipID(role)
  if (!user || !roleId || site != null && !siteId) throw new APIError('Seleccione una persona, un rol y, si corresponde, un sitio.', 400)
  const { actor, db } = await writeAuthority(req, 'memberships.manage')
  const { rows } = await db.execute<{ allowed: boolean }>(sql`
    SELECT illapa_can_grant_role(${actor.id}, ${user}, ${siteId}, ${roleId})
      AND illapa_can_grant_role(${actor.id}, ${user}, ${siteId}, ${relationshipID(existingRole) ?? roleId}) AS allowed`)
  if (!rows[0]?.allowed) throw new APIError('No puede cambiar sus propias concesiones ni conceder capacidades que no posee.', 403)
  if (!revoke) await requireAuthorityRecipient(db, user)
  await attestAuthorityActor(db, actor.id)
}
