import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'

/** ADR-007 §2.1: the admin home presents the editorial modules in Spanish
 * instead of Payload's list of technical collections. Entries follow the
 * effective role; every destination keeps its own server authorization. */
export async function HomeView(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  const user = req.user
  const administrator = (user as { role?: string } | null)?.role === 'administrator'
  const memberships = user?.collection === 'users' ? (await req.payload.db.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM site_memberships m
    JOIN sites s ON s.id = m.site_id WHERE m.user_id = $1 AND s.status <> 'archived'`, [user.id])).rows[0]?.count ?? 0 : 0
  const modules = [
    ...(administrator ? [{ href: '/admin/collections/users', title: 'Usuarios', description: 'Personas con acceso al panel, su rol global y sus membresías por sitio.' }] : []),
    ...(memberships > 0 ? [
      { href: '/admin/editorial?modulo=categorias', title: 'Categorías', description: 'Jerarquía de categorías y etiquetas del sitio activo; determinan las rutas de las páginas.' },
      { href: '/admin/editorial?modulo=paginas', title: 'Páginas', description: 'Crear, editar, revisar y publicar páginas con componentes reutilizables.' },
    ] : []),
    ...(administrator || memberships > 0 ? [{ href: '/admin/configuracion', title: 'Configuración', description: 'Sitios, membresías, políticas, medios, ajustes y datos estructurados.' }] : []),
  ]
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><p className="editorial-eyebrow">ILLAPA CMS</p><h1>Inicio</h1>
        <p>{memberships > 0 ? 'Trabaja siempre en el sitio activo elegido en la cabecera, junto a su perfil.' : administrator ? 'Su cuenta administra personas y sitios. Para editar contenido necesita una membresía en un sitio.' : 'Su cuenta no tiene membresías vigentes. Solicite acceso a un administrador.'}</p></header>
      {modules.length > 0 && <section aria-label="Módulos" className="illapa-settings__group">
        <ul>{modules.map(entry => <li key={entry.href}><a href={entry.href}><strong>{entry.title}</strong><span>{entry.description}</span></a></li>)}</ul>
      </section>}
    </main>
  </DefaultTemplate>
}
