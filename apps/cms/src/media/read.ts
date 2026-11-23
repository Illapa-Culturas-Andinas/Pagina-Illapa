import type { Access } from 'payload'

export const mediaRead: Access = async ({ req }) => {
  if (!req.user || req.user.collection !== 'users') return false
  const { rows } = await req.payload.db.pool.query<{ site_id: number }>(`SELECT m.site_id FROM site_memberships m
    JOIN users u ON u.id=m.user_id WHERE m.user_id=$1 AND (u.lock_until IS NULL OR u.lock_until<=now())`, [req.user.id])
  // Historical metadata remains visible to members for audit. Binary delivery,
  // URL projection and new editorial choices enforce the withdrawal separately.
  return { site: { in: rows.map(row => row.site_id) } }
}
