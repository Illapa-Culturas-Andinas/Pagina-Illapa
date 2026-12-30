import type { ReactNode } from 'react'
import { apiPublicUrl } from '../../shared/platform'
import { Dock } from './Dock'

/** Pone el asistente en todo el panel. La dirección de la API la sabe el servidor. */
export function AssistantProvider({ children }: { children?: ReactNode }) {
  return <Dock apiUrl={apiPublicUrl()}>{children}</Dock>
}
