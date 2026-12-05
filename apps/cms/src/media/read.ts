import type { Access } from 'payload'
import { siteScope } from '../access/permissions.ts'

export const mediaRead: Access = async ({ req }) => {
  const sites = await siteScope(req, 'media.read', true)
  return sites.length ? { site: { in: sites.map(site => site.id) } } : false
}
