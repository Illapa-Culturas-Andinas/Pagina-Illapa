import { MediaWorkspace } from './MediaWorkspace'
import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { EditorialWorkspace } from './EditorialWorkspace'

export function EditorialView(props: AdminViewServerProps) {
  return <DefaultTemplate {...props} {...props.initPageResult}><EditorialWorkspace /></DefaultTemplate>
}

export function MediaView(props: AdminViewServerProps) {
  return <DefaultTemplate {...props} {...props.initPageResult}><MediaWorkspace /></DefaultTemplate>
}
