import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { visibleNavigation } from './navigation/authority'
import { findEntry } from './navigation/tree'
import { requireSession } from './navigation/requireSession'

const views: Record<string, string> = { versiones: 'componentes.versiones', uso: 'componentes.uso' }

/** TER-43 · Módulo Componentes (/admin/componentes). Ruta mínima: el catálogo,
 * las versiones y el uso se presentan en la unidad de componentes globales a
 * partir del registro en código (fuente única); aquí no se crea un catálogo
 * paralelo ni se expone uso entre sitios. */
export async function ComponentsView(props: AdminViewServerProps) {
  requireSession(props, '/admin/componentes')
  const { req } = props.initPageResult
  const vista = props.searchParams?.vista
  const key = typeof vista === 'string' && Object.hasOwn(views, vista) ? views[vista] : 'componentes.catalogo'
  const entry = findEntry(key)!
  const allowed = (await visibleNavigation({ payload: req.payload, user: req.user, req })).has(key)
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>{entry.title}</h1></header>
      {allowed
        ? <p role="status">Esta vista está en preparación. Los tipos de componente se definen y versionan en el código; el panel los mostrará desde ese mismo registro, sin permitir su modificación.</p>
        : <p role="alert">No tiene acceso a esta vista de componentes.</p>}
    </main>
  </DefaultTemplate>
}
