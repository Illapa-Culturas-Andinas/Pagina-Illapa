import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { TemplatesWorkspace } from './TemplatesWorkspace'
import { requireSession } from '../navigation/requireSession'

/** TER-46/47 · Module «Plantillas» (/admin/plantillas). The page shell only;
 * every read and write is authorized by the templates endpoints. */
export function TemplatesView(props: AdminViewServerProps) {
  requireSession(props, '/admin/plantillas')
  return <DefaultTemplate {...props} {...props.initPageResult}><TemplatesWorkspace /></DefaultTemplate>
}
