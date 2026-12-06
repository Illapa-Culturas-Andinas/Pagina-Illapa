import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { TemplatesWorkspace } from './TemplatesWorkspace'

/** TER-46/47 · Module «Plantillas» (/admin/plantillas). The page shell only;
 * every read and write is authorized by the templates endpoints. */
export function TemplatesView(props: AdminViewServerProps) {
  return <DefaultTemplate {...props} {...props.initPageResult}><TemplatesWorkspace /></DefaultTemplate>
}
