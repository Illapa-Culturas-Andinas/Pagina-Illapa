/** Textos de la pantalla de auditoría de accesos. Sin imports, para probarlos aparte. */
const entities: Record<string, string> = {
  users: 'cuenta', authorization_roles: 'rol', site_memberships: 'membresía', global_grants: 'concesión global',
  // HU-00: cambio de la «URL del frontend» de un sitio.
  sites: 'web del sitio',
}

export const auditEntityLabel = (entity: string) => entities[entity] ?? entity

type UrlEvent = { entity: string; previous_frontend_url: string | null; frontend_url: string | null }

/** HU-00: URL anterior y nueva de un cambio de la web de un sitio; `null` en los demás eventos. */
export function frontendUrlChange(event: UrlEvent): { previous: string; next: string } | null {
  if (event.entity !== 'sites') return null
  return { previous: event.previous_frontend_url ?? 'Sin URL', next: event.frontend_url ?? 'Sin URL' }
}
