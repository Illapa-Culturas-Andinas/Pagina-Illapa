import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

/** TER-43: Payload renders custom admin views without a session check. Every
 * module view sends an anonymous or revoked session to the login page and
 * returns there afterwards; data stays authorized by each endpoint. */
export function requireSession(props: AdminViewServerProps, path: string) {
  const user = props.initPageResult.req.user
  if (user && user.collection === 'users') return
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(props.searchParams ?? {})) {
    if (name === 'redirect') continue
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(name, String(item))
  }
  redirect('/admin/login?' + new URLSearchParams({ redirect: path + (query.size ? '?' + query : '') }))
}
