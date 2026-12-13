import type { Payload, PayloadRequest, TypedUser } from 'payload'
import { ContextBar } from './ContextBar'
import { visibleNavigation } from './authority'

/** Acción de cabecera presente en todas las vistas del panel (propias y de
 * colecciones de Payload): regreso contextual y breadcrumbs. */
export async function NavigationContextBar(props: { payload: Payload; user?: TypedUser | null; req?: PayloadRequest }) {
  if (!props.user || props.user.collection !== 'users') return null
  return <ContextBar visible={[...await visibleNavigation(props)]} />
}
