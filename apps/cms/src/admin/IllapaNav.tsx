import { DefaultNav } from '@payloadcms/next/rsc'
import type { ServerProps } from 'payload'

/** ADR-007 §2.1: Payload's own navigation shell (hamburger, preferences,
 * logout) without the generated list of collections; the module links come
 * from `beforeNavLinks`. Collections stay reachable by their admin routes and
 * keep their server-side access control. */
export function IllapaNav(props: Parameters<typeof DefaultNav>[0] & ServerProps) {
  return DefaultNav({ ...props, visibleEntities: { collections: [], globals: [] } })
}
