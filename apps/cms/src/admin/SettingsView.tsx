import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'

type Entry = { href: string; title: string; description: string }
type Group = { title: string; description: string; entries: Entry[] }

/** ADR-007 §2.1: secondary functions grouped by responsibility, outside the
 * primary navigation. Links only appear for users whose role can use them; the
 * destinations keep their own server-side authorization. */
export async function SettingsView(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  const user = req.user
  const administrator = (user as { role?: string } | null)?.role === 'administrator'
  const memberships = user?.collection === 'users' ? (await req.payload.db.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM site_memberships m
    JOIN sites s ON s.id = m.site_id WHERE m.user_id = $1 AND s.status <> 'archived'`, [user.id])).rows[0]?.count ?? 0 : 0
  const groups: Group[] = []
  if (memberships > 0) {
    groups.push({ title: 'Sitio activo', description: 'Ajustes y contenido de apoyo del sitio seleccionado en la cabecera.', entries: [
      { href: '/admin/editorial?modulo=ajustes', title: 'Ajustes del sitio', description: 'Marca, navegación, contacto y SEO del sitio.' },
      { href: '/admin/medios', title: 'Biblioteca de medios', description: 'Imágenes y documentos gobernados del sitio.' },
      { href: '/admin/editorial?modulo=categorias', title: 'Etiquetas', description: 'Etiquetas planas del sitio (en el módulo Categorías).' },
      { href: '/admin/editorial?modulo=heredado', title: 'Contenido heredado', description: 'Tours, destinos, experiencias y artículos anteriores, hasta su migración a Páginas.' },
    ] })
  }
  if (administrator) {
    groups.push({ title: 'Personas y permisos', description: 'Sitios, membresías y políticas editoriales.', entries: [
      { href: '/admin/collections/sites', title: 'Sitios', description: 'Identidad, mercado, idioma de contenido y estado de cada sitio.' },
      { href: '/admin/collections/site-memberships', title: 'Membresías', description: 'Roles de cada persona por sitio (editor, revisor, publicador).' },
      { href: '/admin/collections/editorial-policies', title: 'Políticas editoriales', description: 'Quórum de revisión y publicación por sitio y modelo.' },
      { href: '/admin/collections/policy-delegations', title: 'Delegaciones', description: 'Personas autorizadas a gestionar políticas.' },
    ] })
    groups.push({ title: 'Datos estructurados', description: 'Esquemas declarativos y su exposición pública.', entries: [
      { href: '/admin/collections/declarative-definitions', title: 'Definiciones declarativas', description: 'Tipos de datos sin código.' },
      { href: '/admin/collections/declarative-entries', title: 'Entradas declarativas', description: 'Registros de esos tipos.' },
      { href: '/admin/collections/declarative-exposures', title: 'Exposición pública', description: 'Campos publicables de cada definición.' },
    ] })
  }
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><p className="editorial-eyebrow">CONFIGURACIÓN</p><h1>Configuración</h1>
        <p>Funciones secundarias agrupadas por responsabilidad. La auditoría editorial se consulta en el historial de cada documento.</p></header>
      {!groups.length && <p>No tiene funciones de configuración disponibles.</p>}
      {groups.map(group => <section key={group.title} aria-labelledby={`group-${group.title}`} className="illapa-settings__group">
        <h2 id={`group-${group.title}`}>{group.title}</h2><p>{group.description}</p>
        <ul>{group.entries.map(entry => <li key={entry.href + entry.title}><a href={entry.href}><strong>{entry.title}</strong><span>{entry.description}</span></a></li>)}</ul>
      </section>)}
    </main>
  </DefaultTemplate>
}
