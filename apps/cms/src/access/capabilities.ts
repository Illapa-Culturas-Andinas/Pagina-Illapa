export const capabilityCatalog = {
  'pages.read': { scope: 'site', group: 'Páginas', label: 'Leer páginas' },
  'pages.create': { scope: 'site', group: 'Páginas', label: 'Crear borradores' },
  'pages.update': { scope: 'site', group: 'Páginas', label: 'Editar borradores y devolver versiones' },
  'pages.submit': { scope: 'site', group: 'Páginas', label: 'Enviar versiones a revisión' },
  'pages.review': { scope: 'site', group: 'Páginas', label: 'Rechazar versiones' },
  'pages.approve': { scope: 'site', group: 'Páginas', label: 'Aprobar versiones' },
  'pages.publish': { scope: 'site', group: 'Páginas', label: 'Publicar versiones aprobadas' },
  'pages.publish.direct': { scope: 'site', group: 'Páginas', label: 'Publicar páginas directamente' },
  'categories.manage': { scope: 'site', group: 'Contenido del sitio', label: 'Gestionar categorías y etiquetas' },
  'media.read': { scope: 'site', group: 'Medios', label: 'Consultar medios privados' },
  'media.manage': { scope: 'site', group: 'Medios', label: 'Cargar y enviar medios a revisión' },
  'media.review': { scope: 'site', group: 'Medios', label: 'Revisar medios' },
  'media.publish': { scope: 'site', group: 'Medios', label: 'Publicar y retirar medios' },
  'settings.manage': { scope: 'site', group: 'Configuración', label: 'Gestionar ajustes editoriales del sitio' },
  'policies.manage': { scope: 'site', group: 'Configuración', label: 'Configurar políticas editoriales' },
  'declarative.exposure': { scope: 'site', group: 'Configuración', label: 'Gestionar exposición de registros declarativos' },
  'sites.manage': { scope: 'global', group: 'Configuración', label: 'Gestionar el catálogo de sitios' },
  'declarative.manage': { scope: 'global', group: 'Configuración', label: 'Crear definiciones declarativas' },
  'templates.manage': { scope: 'global', group: 'Plantillas', label: 'Gestionar plantillas' },
  'templates.review': { scope: 'global', group: 'Plantillas', label: 'Revisar plantillas (aprobar, rechazar, devolver)' },
  'templates.publish': { scope: 'global', group: 'Plantillas', label: 'Publicar plantillas' },
  'users.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar cuentas' },
  'roles.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar roles' },
  'memberships.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar membresías y concesiones' },
  'audit.read': { scope: 'global', group: 'Usuarios', label: 'Consultar permisos efectivos y auditoría' },
} as const

export type Capability = keyof typeof capabilityCatalog
export type Scope = 'site' | 'global'
export type ScopedCapability<S extends Scope> = { [C in Capability]: typeof capabilityCatalog[C]['scope'] extends S ? C : never }[Capability]
export type SiteCapability = ScopedCapability<'site'>
export type GlobalCapability = ScopedCapability<'global'>
export const capabilities = Object.keys(capabilityCatalog) as Capability[]

export function validCapabilities(value: unknown, scope: unknown): value is Capability[] {
  return (scope === 'site' || scope === 'global') && Array.isArray(value) &&
    new Set(value).size === value.length && value.every(capability => typeof capability === 'string' &&
      Object.hasOwn(capabilityCatalog, capability) && capabilityCatalog[capability as Capability].scope === scope)
}

// Compatibility for additional-reviewer requirements on historical policies.
export const additionalReviewCapability = { editor: 'pages.update', publisher: 'pages.publish' } as const

export function editorialModelCapability(collection: string): SiteCapability | undefined {
  if (collection === 'categories' || collection === 'tags') return 'categories.manage'
  if (collection === 'site-settings') return 'settings.manage'
}

export const pageCapabilities = {
  create: 'pages.create', edit: 'pages.update', submit: 'pages.submit', return: 'pages.update',
  approve: 'pages.approve', reject: 'pages.review', publish: 'pages.publish', 'publish-direct': 'pages.publish.direct',
} as const satisfies Record<string, SiteCapability>
