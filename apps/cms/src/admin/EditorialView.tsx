import { MediaWorkspace } from './MediaWorkspace'
import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { EditorialWorkspace } from './EditorialWorkspace'
import { requireSession } from './navigation/requireSession'

export function EditorialView(props: AdminViewServerProps) {
  requireSession(props, '/admin/editorial')
  // Cada módulo editorial es una pantalla propia: cambiar de módulo reinicia su estado.
  const modulo = typeof props.searchParams?.modulo === 'string' ? props.searchParams.modulo : 'paginas'
  return <DefaultTemplate {...props} {...props.initPageResult}><EditorialWorkspace key={modulo} /></DefaultTemplate>
}

export function MediaView(props: AdminViewServerProps) {
  requireSession(props, '/admin/medios')
  return <DefaultTemplate {...props} {...props.initPageResult}><MediaWorkspace /></DefaultTemplate>
}
