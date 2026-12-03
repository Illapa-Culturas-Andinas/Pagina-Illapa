import type { PayloadRequest } from 'payload'
import { isAdministrator } from './administrator.ts'

export const canAccessAdmin = async ({ req }: { req: PayloadRequest }): Promise<boolean> => {
  if (await isAdministrator({ req })) return true
  if (!req.user || req.user.collection !== 'users') return false
  const result = await req.payload.db.pool.query(`SELECT m.id FROM site_memberships m JOIN users u ON u.id=m.user_id
    WHERE m.user_id=$1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP) UNION ALL SELECT user_id FROM editorial_policy_managers WHERE user_id=$1 LIMIT 1`, [req.user.id])
  return result.rows.length > 0
}
