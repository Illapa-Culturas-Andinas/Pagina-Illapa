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

type BasePathEvent = { entity: string; previous_frontend_base_path?: string | null; frontend_base_path?: string | null }

/** HU-01: ruta base anterior y nueva del mismo cambio; `null` en los demás
 * eventos y en los de `sites` anteriores a HU-01, que no la registraban. */
export function frontendBasePathChange(event: BasePathEvent): { previous: string; next: string } | null {
  if (event.entity !== 'sites' || !event.previous_frontend_base_path && !event.frontend_base_path) return null
  return { previous: event.previous_frontend_base_path || 'Sin ruta base', next: event.frontend_base_path || 'Sin ruta base' }
}
