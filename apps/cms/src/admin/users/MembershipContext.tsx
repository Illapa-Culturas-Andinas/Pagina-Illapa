import type { UIFieldServerProps } from 'payload'

const siteStatus = { active: 'Activo', draft: 'Borrador', archived: 'Archivado' } as const

export async function MembershipContext({ req, data }: UIFieldServerProps) {
  if (typeof data.id !== 'number' || !Number.isInteger(data.id)) return null
  const membership = await req.payload.findByID({ collection: 'site-memberships', id: data.id, req,
    overrideAccess: false, disableErrors: true, depth: 1 })
  if (!membership?.user || typeof membership.user !== 'object' || !membership.site || typeof membership.site !== 'object') return null
  const { user, site } = membership
  return <section aria-label="Contexto del acceso">
    <dl>
      <dt>Cuenta</dt><dd>{user.email}</dd>
      <dt>Sitio</dt><dd>{site.name} ({site.siteId})</dd>
      <dt>Estado del sitio</dt><dd>{siteStatus[site.status]}</dd>
    </dl>
    <p>El rol se aplica únicamente a este sitio. Para revocar este acceso, elimine la membresía.</p>
  </section>
}
