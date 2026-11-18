import type { PayloadRequest } from 'payload'

// Re-read authority: JWTs and Local API callers may carry stale roles.
export async function isAdministrator({ req }: { req: PayloadRequest }): Promise<boolean> {
  if (!req.user || req.user.collection !== 'users') return false
  const current = await req.payload.findByID({
    collection: 'users', id: req.user.id, overrideAccess: true, req,
    disableErrors: true, depth: 0,
  })
  return current?.role === 'administrator' && (!current.lockUntil || new Date(current.lockUntil).getTime() <= Date.now())
}
