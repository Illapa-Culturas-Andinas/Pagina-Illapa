export const capabilityCatalog = {
  'pages.read': { scope: 'site', group: 'Páginas', label: 'Leer páginas',
    description: 'Consultar contenido editorial de trabajo.', actions: 'Ver páginas, versiones accesibles y registros declarativos del sitio.',
    conditions: 'Sujeto al sitio activo y a las restricciones de lectura del recurso.' },
  'pages.create': { scope: 'site', group: 'Páginas', label: 'Crear borradores',
    description: 'Iniciar contenido editorial.', actions: 'Crear borradores de páginas y registros declarativos.',
    conditions: 'El sitio debe admitir escritura y el registro debe usar la versión vigente de su tipo.' },
  'pages.update': { scope: 'site', group: 'Páginas', label: 'Editar borradores y devolver versiones',
    description: 'Modificar el contenido de trabajo.', actions: 'Guardar borradores y devolver versiones a edición.',
    conditions: 'La revisión y el estado del recurso deben permitir la operación.' },
  'pages.submit': { scope: 'site', group: 'Páginas', label: 'Enviar versiones a revisión',
    description: 'Iniciar la revisión editorial de una versión.', actions: 'Enviar páginas y registros declarativos a revisión.',
    conditions: 'Requiere una versión en un estado admisible y fija la política de la ronda.' },
  'pages.review': { scope: 'site', group: 'Páginas', label: 'Rechazar versiones',
    description: 'Registrar una decisión negativa durante la revisión.', actions: 'Rechazar una página o registro declarativo en revisión.',
    conditions: 'El revisor debe ser distinto del autor y cumplir la política de la ronda.' },
  'pages.approve': { scope: 'site', group: 'Páginas', label: 'Aprobar versiones',
    description: 'Registrar una decisión favorable durante la revisión.', actions: 'Aprobar el contenido de una versión en revisión.',
    conditions: 'Requiere independencia del autor, quórum y las capacidades adicionales de la política cuando correspondan.' },
  'pages.publish': { scope: 'site', group: 'Páginas', label: 'Publicar versiones aprobadas',
    description: 'Aplicar una versión que completó su revisión.', actions: 'Publicar versiones aprobadas y retirar o archivar registros declarativos.',
    conditions: 'Publicar requiere un sitio activo, aprobación vigente y la independencia que marque la política.' },
  'pages.publish.direct': { scope: 'site', group: 'Páginas', label: 'Publicar páginas directamente',
    description: 'Publicar una versión de página por el flujo directo.', actions: 'Publicar el borrador vigente con evidencia del actor y de la versión.',
    conditions: 'El sitio debe estar activo y la política debe permitir este modo para el perfil.' },
  'categories.manage': { scope: 'site', group: 'Contenido del sitio', label: 'Gestionar categorías y etiquetas',
    description: 'Mantener la clasificación editorial del sitio.', actions: 'Consultar, crear y editar categorías y etiquetas.',
    conditions: 'La jerarquía debe permanecer en el mismo sitio y se protegen las rutas publicadas.' },
  'media.read': { scope: 'site', group: 'Medios', label: 'Consultar medios privados',
    description: 'Consultar la biblioteca editorial del sitio.', actions: 'Listar medios y acceder a archivos privados autorizados.',
    conditions: 'La lectura se vincula al sitio y al estado del archivo.' },
  'media.manage': { scope: 'site', group: 'Medios', label: 'Cargar y enviar medios a revisión',
    description: 'Preparar archivos para el flujo editorial.', actions: 'Subir archivos y enviar medios a revisión.',
    conditions: 'La carga se valida y el envío exige un estado admisible.' },
  'media.review': { scope: 'site', group: 'Medios', label: 'Revisar medios',
    description: 'Resolver la revisión de un archivo.', actions: 'Aprobar o devolver un medio en revisión.',
    conditions: 'El revisor debe ser distinto del autor.' },
  'media.publish': { scope: 'site', group: 'Medios', label: 'Publicar y retirar medios',
    description: 'Gestionar la disponibilidad de archivos gobernados.', actions: 'Publicar un medio aprobado o retirar un medio publicado.',
    conditions: 'Publicar exige revisión vigente y un sitio activo. La retirada respeta referencias protegidas.' },
  'settings.manage': { scope: 'site', group: 'Configuración', label: 'Gestionar ajustes editoriales del sitio',
    description: 'Mantener la configuración editorial de un mercado.', actions: 'Consultar, crear y editar borradores de ajustes del sitio.',
    conditions: 'Las transiciones del flujo editorial tienen sus propios permisos y validaciones.' },
  'policies.manage': { scope: 'site', group: 'Configuración', label: 'Configurar políticas editoriales',
    description: 'Establecer las reglas que rigen futuras rondas.', actions: 'Consultar políticas y crear su siguiente versión.',
    conditions: 'Requiere un sitio sin archivar y una revisión consecutiva. Las versiones anteriores se conservan.' },
  'declarative.exposure': { scope: 'site', group: 'Configuración', label: 'Gestionar exposición de registros declarativos',
    description: 'Resolver qué versiones de tipos admiten lectura pública.', actions: 'Habilitar o retirar la lectura de campos públicos de registros publicados.',
    conditions: 'El decisor debe ser distinto del creador del tipo. Habilitar exige campos marcados como públicos y un sitio sin archivar.' },
  'sites.manage': { scope: 'global', group: 'Configuración', label: 'Gestionar el catálogo de sitios',
    description: 'Mantener los sitios registrados en el CMS.', actions: 'Crear sitios y cambiar sus datos administrativos o estado.',
    conditions: 'El identificador del sitio es permanente. La activación está sujeta a las reglas de integridad.' },
  'declarative.manage': { scope: 'global', group: 'Configuración', label: 'Crear definiciones declarativas',
    description: 'Administrar el catálogo de tipos y campos declarativos.', actions: 'Consultar las definiciones y crear una versión de un tipo para un sitio.',
    conditions: 'Requiere un sitio sin archivar y un número de versión consecutivo. Exponer registros requiere otro permiso e independencia.' },
  'templates.manage': { scope: 'global', group: 'Plantillas', label: 'Gestionar plantillas',
    description: 'Preparar plantillas globales y sus revisiones de trabajo.', actions: 'Crear, editar, restaurar, derivar, proponer promociones y enviar a revisión.',
    conditions: 'Las decisiones de revisión y publicación son independientes. Derivar o promover exige acceso al contenido de origen.' },
  'templates.review': { scope: 'global', group: 'Plantillas', label: 'Revisar plantillas (aprobar, rechazar, devolver)',
    description: 'Resolver la revisión de una versión de plantilla global.', actions: 'Aprobar, rechazar o devolver una revisión.',
    conditions: 'La revisión debe estar en el estado adecuado y el revisor debe ser independiente.' },
  'templates.publish': { scope: 'global', group: 'Plantillas', label: 'Publicar plantillas',
    description: 'Cambiar la versión global que usan las páginas vinculadas.', actions: 'Publicar una revisión de plantilla aprobada.',
    conditions: 'La aprobación debe seguir vigente. La publicación directa de plantillas corresponde al administrador global.' },
  'users.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar cuentas',
    description: 'Administrar cuentas del directorio.', actions: 'Consultar cuentas y desbloquear o eliminar cuentas elegibles.',
    conditions: 'Solo un administrador global crea cuentas. La gestión delegada protege las cuentas con asignaciones y exige capacidades compatibles.' },
  'roles.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar roles',
    description: 'Mantener los conjuntos de capacidades del CMS.', actions: 'Crear roles y cambiar sus capacidades dentro del ámbito fijado.',
    conditions: 'Solo se pueden administrar capacidades que se poseen y roles ajenos. El ámbito es permanente.' },
  'memberships.manage': { scope: 'global', group: 'Usuarios', label: 'Gestionar membresías y concesiones',
    description: 'Administrar los accesos de otras cuentas.', actions: 'Asignar, cambiar o revocar membresías y conceder o revocar permisos globales.',
    conditions: 'El operador debe poseer cada capacidad en su ámbito de destino. Se prohíbe concederse accesos a sí mismo.' },
  'audit.read': { scope: 'global', group: 'Usuarios', label: 'Consultar permisos efectivos y auditoría',
    description: 'Consultar la autoridad vigente y la evidencia de cambios de acceso.', actions: 'Consultar capacidades y sus orígenes, y leer el historial de cuentas, roles y asignaciones.',
    conditions: 'Acceso de lectura a información administrativa de todo el CMS, incluidos identificadores de cuentas.' },
} as const

export type Capability = keyof typeof capabilityCatalog
export type Scope = 'site' | 'global'
export const scopeLabels: Record<Scope, string> = { site: 'Por sitio', global: 'Global' }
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
