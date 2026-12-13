import type { PayloadRequest } from 'payload'
import { accessibleSites } from '../editorial/activeSite.ts'
import { globalCapabilities } from './permissions.ts'

export async function canAccessAdmin({ req }: { req: PayloadRequest }): Promise<boolean> {
  return (await globalCapabilities(req)).length > 0 || (await accessibleSites(req)).length > 0
}
