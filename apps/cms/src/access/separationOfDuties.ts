import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import type { lockAuthority } from '../editorial/authority'
import type { Capability } from './capabilities'

// Keep this list aligned with the migration's default-deny classification.
// Authorization reads the effective capabilities from PostgreSQL.
export const accountManagementCompatible = ['users.manage', 'audit.read', 'pages.read', 'media.read'] as const satisfies readonly Capability[]

export async function requireAuthorityRecipient(db: Awaited<ReturnType<typeof lockAuthority>>, target: number) {
  const { rows: [result] } = await db.execute<{ allowed: boolean }>(sql`
    SELECT illapa_account_eligible_for_authority(${target}) AS allowed`)
  if (!result?.allowed) throw new APIError('No se puede asignar autoridad a la cuenta indicada.', 403)
}
