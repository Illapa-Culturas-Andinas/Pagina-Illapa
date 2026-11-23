import type { Access } from 'payload'

export const mediaRead: Access = async ({ req }) => {
  if (!req.user || req.user.collection !== 'users') return false
  const { rows } = await req.payload.db.pool.query<{ site_id: number }>(`SELECT m.site_id FROM site_memberships m
    JOIN users u ON u.id=m.user_id WHERE m.user_id=$1 AND (u.lock_until IS NULL OR u.lock_until<=now())`, [req.user.id])
  const withdrawn = await req.payload.db.pool.query<{ media_id: number }>(
    'SELECT w.media_id FROM media_withdrawals w JOIN media m ON m.id=w.media_id WHERE m.site_id=ANY($1::int[])',
    [rows.map(row => row.site_id)])
  return { site: { in: rows.map(row => row.site_id) }, ...(withdrawn.rows.length && {
    id: { not_in: withdrawn.rows.map(row => row.media_id) },
  }) }
}
