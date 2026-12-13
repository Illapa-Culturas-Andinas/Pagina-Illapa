import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { ModuleLanding } from './navigation/ModuleLanding'
import { requireSession } from './navigation/requireSession'

/** Portada de Configuración (/admin/configuracion), derivada del árbol de navegación. */
export function SettingsView(props: AdminViewServerProps) {
  requireSession(props, '/admin/configuracion')
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <ModuleLanding req={props.initPageResult.req} module="configuracion" denied="No hay funciones de configuración disponibles para su cuenta." />
  </DefaultTemplate>
}
