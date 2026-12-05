import type { ServerProps } from 'payload'
import { ModuleLink } from './ModuleLink'

/** ADR-007 §2.1: the primary navigation holds only Usuarios, Categorías and
 * Páginas, plus one Configuración entry. Visibility follows effective
 * permissions; it is never the authorization itself (server access, the
 * editorial command and PostgreSQL roles still decide every operation). */
export async function ModuleLinks({ payload, user }: ServerProps) {
  if (!user || user.collection !== 'users') return null
  const administrator = (user as { role?: string }).role === 'administrator'
  const memberships = await payload.db.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM site_memberships m
    JOIN users u ON u.id = m.user_id JOIN sites s ON s.id = m.site_id
    WHERE m.user_id = $1 AND s.status <> 'archived' AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`, [user.id])
  const editorial = memberships.rows[0]?.count > 0
  return <nav className="illapa-modules" aria-label="Módulos principales">
    <ul>
      {administrator && <li><ModuleLink href="/admin/collections/users" match="/admin/collections/users">Usuarios</ModuleLink></li>}
      {editorial && <li><ModuleLink href="/admin/editorial?modulo=categorias" match="modulo=categorias">Categorías</ModuleLink></li>}
      {editorial && <li><ModuleLink href="/admin/editorial?modulo=paginas" match="modulo=paginas">Páginas</ModuleLink></li>}
    </ul>
    {(administrator || editorial) && <ul className="illapa-modules__secondary">
      <li><ModuleLink href="/admin/configuracion" match="/admin/configuracion">Configuración</ModuleLink></li>
    </ul>}
  </nav>
}
