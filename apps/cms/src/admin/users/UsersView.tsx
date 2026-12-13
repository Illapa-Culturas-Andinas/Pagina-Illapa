import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { ModuleLanding } from '../navigation/ModuleLanding'
import { requireSession } from '../navigation/requireSession'

/** Portada del módulo Usuarios (/admin/personas). La consulta de permisos y la
 * auditoría de accesos tienen rutas propias (TER-43). */
export function UsersView(props: AdminViewServerProps) {
  requireSession(props, '/admin/personas')
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <ModuleLanding req={props.initPageResult.req} module="usuarios" denied="No tiene acceso a la administración de usuarios." />
  </DefaultTemplate>
}
