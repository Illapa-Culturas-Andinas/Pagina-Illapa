import type { GlobalCapability, SiteCapability } from '../../access/capabilities.ts'

/**
 * TER-43 · Navegación jerárquica del panel: fuente única de módulos, submódulos,
 * destinos, reglas de coincidencia y visibilidad.
 *
 * El árbol es código puro (sin React ni acceso a datos) para que el sidebar, los
 * breadcrumbs, la flecha de regreso, las portadas de módulo y el cambio de sitio
 * deriven del mismo contrato y se prueben con `node --test`.
 *
 * La visibilidad se evalúa sobre un único objeto de autoridad calculado en el
 * servidor (`navigationAuthority`). Ocultar una entrada nunca sustituye la
 * autorización de las vistas, colecciones y endpoints, que se decide en servidor.
 */
export type NavigationAuthority = {
  /** Administrador global vigente (cuenta no bloqueada), releído en servidor. */
  administrator: boolean
  /** Capacidades globales efectivas. */
  global: readonly GlobalCapability[]
  /** Unión de las capacidades efectivas en los sitios accesibles no archivados. */
  site: readonly SiteCapability[]
  /** Autoridad global sobre plantillas, derivada en servidor de la lista compartida
   * `templateCapabilities` (R2-4): el árbol no nombra capacidades de plantillas. */
  templates: { any: boolean; manage: boolean; review: boolean; publish: boolean }
}
type Visibility = (authority: NavigationAuthority) => boolean
/** Valor exigido de un parámetro; `null` exige que el parámetro no esté presente. */
type QueryRule = Readonly<Record<string, string | null>>
export type MatchRule = { path: string; prefix?: boolean; query?: QueryRule }
/** Parámetros de listado que el regreso y el cambio de sitio conservan, saneados. */
export type PreservedParam = 'coleccion' | 'pagina' | 'q' | 'categoria' | 'modalidad'

export type NavEntry = {
  key: string
  title: string
  href: string
  match: readonly MatchRule[]
  visible: Visibility
  /** `site`: los datos dependen del sitio activo; `global`: biblioteca común. */
  scope: 'site' | 'global'
  /** Cómo se identifica un registro abierto: segmento de colección o parámetro `id`. */
  record?: 'path' | 'query'
  /** Vista de creación: su listado es el primer submódulo del módulo. */
  creates?: boolean
  preserve?: readonly PreservedParam[]
  /** Funciones subordinadas (tercer nivel), p. ej. delegaciones bajo políticas. */
  children?: readonly NavEntry[]
}
export type NavModule = {
  key: string
  title: string
  /** Portada propia del módulo; si falta, el módulo enlaza su primer submódulo visible. */
  landing?: string
  secondary?: boolean
  entries: readonly NavEntry[]
}

const globally = (...capabilities: GlobalCapability[]): Visibility => authority =>
  capabilities.some(capability => authority.global.includes(capability))
const onSite = (...capabilities: SiteCapability[]): Visibility => authority =>
  authority.administrator || capabilities.some(capability => authority.site.includes(capability))
const either = (...rules: Visibility[]): Visibility => authority => rules.some(rule => rule(authority))
const onlyAdministrator: Visibility = authority => authority.administrator

const templateAuthority: Visibility = authority => authority.templates.any
const templateManager: Visibility = authority => authority.templates.manage
const templateDecider: Visibility = authority => authority.templates.review || authority.templates.publish
const pageReader = onSite('pages.read')
const settingsReader = onSite('settings.manage', 'pages.read')
const editorialPreserve = ['pagina', 'q'] as const
const pagePreserve = [...editorialPreserve, 'categoria', 'modalidad'] as const

function collection(slug: string, rest: Omit<NavEntry, 'href' | 'match' | 'record'>): NavEntry {
  const path = `/admin/collections/${slug}`
  return { href: path, match: [{ path, prefix: true }], record: 'path', ...rest }
}
function editorial(query: Record<string, string>, rest: Omit<NavEntry, 'href' | 'match'> & { alsoWhen?: QueryRule }): NavEntry {
  const { alsoWhen, ...entry } = rest
  const match: MatchRule[] = [{ path: '/admin/editorial', query }]
  if (alsoWhen) match.push({ path: '/admin/editorial', query: alsoWhen })
  return { href: '/admin/editorial?' + new URLSearchParams(query), match, ...entry }
}
function view(path: string, query: Record<string, string> | null, rest: Omit<NavEntry, 'href' | 'match'>): NavEntry {
  return { href: query ? `${path}?${new URLSearchParams(query)}` : path, match: [{ path, query: query ?? undefined }], ...rest }
}

export const navigationTree: readonly NavModule[] = [
  {
    key: 'usuarios', title: 'Usuarios', landing: '/admin/personas',
    entries: [
      collection('users', { key: 'usuarios.todos', title: 'Todos los usuarios', scope: 'global', visible: globally('users.manage', 'memberships.manage', 'audit.read') }),
      collection('authorization-roles', { key: 'usuarios.roles', title: 'Roles y permisos', scope: 'global', visible: globally('roles.manage', 'memberships.manage', 'audit.read') }),
      collection('site-memberships', { key: 'usuarios.accesos', title: 'Accesos por sitio', scope: 'global', visible: globally('memberships.manage') }),
      collection('global-grants', { key: 'usuarios.globales', title: 'Permisos globales', scope: 'global', visible: globally('memberships.manage') }),
      view('/admin/personas/consulta', null, { key: 'usuarios.consulta', title: 'Consultar permisos', scope: 'global', visible: globally('audit.read') }),
      view('/admin/personas/auditoria', null, { key: 'usuarios.auditoria', title: 'Auditoría de accesos', scope: 'global', visible: globally('audit.read') }),
    ],
  },
  {
    key: 'categorias', title: 'Categorías',
    entries: [
      editorial({ modulo: 'categorias' }, { key: 'categorias.todas', title: 'Todas las categorías', scope: 'site', record: 'query',
        preserve: ['coleccion', ...editorialPreserve], visible: onSite('pages.read', 'categories.manage') }),
      editorial({ modulo: 'categorias', vista: 'nuevo' }, { key: 'categorias.crear', title: 'Crear categoría', scope: 'site', creates: true,
        visible: onSite('categories.manage', 'pages.create') }),
      editorial({ modulo: 'categorias', coleccion: 'tags' }, { key: 'categorias.etiquetas', title: 'Etiquetas', scope: 'site', record: 'query',
        preserve: editorialPreserve, visible: onSite('pages.read', 'categories.manage') }),
    ],
  },
  {
    key: 'paginas', title: 'Páginas',
    entries: [
      editorial({ modulo: 'paginas' }, { key: 'paginas.todas', title: 'Todas las páginas', scope: 'site', record: 'query',
        preserve: pagePreserve, visible: pageReader, alsoWhen: { modulo: null } }),
      editorial({ modulo: 'paginas', vista: 'nuevo' }, { key: 'paginas.crear', title: 'Crear página', scope: 'site', creates: true, visible: onSite('pages.create') }),
      editorial({ modulo: 'paginas', estado: 'draft' }, { key: 'paginas.borradores', title: 'Borradores', scope: 'site', record: 'query', preserve: pagePreserve, visible: pageReader }),
      editorial({ modulo: 'paginas', estado: 'in-review' }, { key: 'paginas.revision', title: 'En revisión', scope: 'site', record: 'query', preserve: pagePreserve, visible: pageReader }),
      editorial({ modulo: 'paginas', estado: 'published' }, { key: 'paginas.publicadas', title: 'Publicadas', scope: 'site', record: 'query', preserve: pagePreserve, visible: pageReader }),
    ],
  },
  {
    key: 'plantillas', title: 'Plantillas',
    entries: [
      view('/admin/plantillas', null, { key: 'plantillas.todas', title: 'Todas las plantillas', scope: 'global', record: 'query', preserve: ['q'], visible: templateAuthority }),
      view('/admin/plantillas', { vista: 'nuevo' }, { key: 'plantillas.crear', title: 'Crear plantilla', scope: 'global', creates: true, visible: templateManager }),
      view('/admin/plantillas', { vista: 'desde-pagina' }, { key: 'plantillas.desde-pagina', title: 'Crear desde página', scope: 'global', creates: true, visible: templateManager }),
      view('/admin/plantillas', { vista: 'revision' }, { key: 'plantillas.revision', title: 'Revisión y publicación', scope: 'global', record: 'query', preserve: ['q'],
        visible: templateDecider }),
    ],
  },
  {
    // Catálogo global definido en código (Code First); nunca se filtra por sitio.
    key: 'componentes', title: 'Componentes',
    entries: [
      view('/admin/componentes', null, { key: 'componentes.catalogo', title: 'Catálogo global', scope: 'global', visible: either(pageReader, templateAuthority) }),
      view('/admin/componentes', { vista: 'versiones' }, { key: 'componentes.versiones', title: 'Versiones y compatibilidad', scope: 'global', visible: either(pageReader, templateAuthority) }),
      // El uso atraviesa sitios: exige autoridad global sobre plantillas o administración.
      view('/admin/componentes', { vista: 'uso' }, { key: 'componentes.uso', title: 'Uso y dependencias', scope: 'global', visible: either(onlyAdministrator, templateAuthority) }),
    ],
  },
  {
    key: 'configuracion', title: 'Configuración', landing: '/admin/configuracion', secondary: true,
    entries: [
      collection('sites', { key: 'configuracion.sitios', title: 'Sitios y mercados', scope: 'global', visible: globally('sites.manage') }),
      editorial({ modulo: 'ajustes', seccion: 'identidad' }, { key: 'configuracion.identidad', title: 'Identidad del sitio', scope: 'site', record: 'query',
        visible: settingsReader, alsoWhen: { modulo: 'ajustes', seccion: null } }),
      editorial({ modulo: 'ajustes', seccion: 'menus' }, { key: 'configuracion.menus', title: 'Menús y navegación', scope: 'site', record: 'query', visible: settingsReader }),
      editorial({ modulo: 'ajustes', seccion: 'encabezado-pie' }, { key: 'configuracion.encabezado-pie', title: 'Encabezado y pie', scope: 'site', record: 'query', visible: settingsReader }),
      editorial({ modulo: 'ajustes', seccion: 'contacto' }, { key: 'configuracion.contacto', title: 'Contacto y redes', scope: 'site', record: 'query', visible: settingsReader }),
      editorial({ modulo: 'ajustes', seccion: 'seo' }, { key: 'configuracion.seo', title: 'SEO', scope: 'site', record: 'query', visible: settingsReader }),
      view('/admin/medios', null, { key: 'configuracion.medios', title: 'Biblioteca de medios', scope: 'site', visible: onSite('media.read') }),
      collection('editorial-policies', { key: 'configuracion.politicas', title: 'Políticas editoriales', scope: 'site', visible: onSite('policies.manage'),
        children: [collection('policy-delegations', { key: 'configuracion.politicas.delegaciones', title: 'Delegaciones de políticas', scope: 'site', visible: onlyAdministrator })] }),
      collection('declarative-definitions', { key: 'configuracion.tipos', title: 'Tipos y campos personalizados', scope: 'global',
        visible: either(globally('declarative.manage'), onSite('pages.read', 'declarative.exposure')),
        children: [
          collection('declarative-entries', { key: 'configuracion.tipos.registros', title: 'Registros declarativos', scope: 'site', visible: pageReader }),
          collection('declarative-exposures', { key: 'configuracion.tipos.exposiciones', title: 'Exposición de registros', scope: 'site', visible: onSite('declarative.exposure', 'pages.read') }),
        ] }),
      // Acceso técnico a los modelos heredados y extensiones sin módulo propio.
      editorial({ modulo: 'heredado' }, { key: 'configuracion.heredado', title: 'Contenido heredado', scope: 'site', record: 'query',
        preserve: ['coleccion', ...editorialPreserve], visible: pageReader }),
    ],
  },
]

export type NavLocation = {
  module: NavModule
  /** Submódulo activo; `null` en la portada del módulo. */
  entry: NavEntry | null
  /** Submódulos superiores del activo (tercer nivel). */
  ancestors: readonly NavEntry[]
  record: { id: string } | { creating: true } | null
}
type URLish = { pathname: string; searchParams: URLSearchParams }

const recordId = /^\d{1,18}$/
const trimSlash = (path: string) => path.length > 1 ? path.replace(/\/+$/, '') : path

function pathMatches(rule: MatchRule, pathname: string) {
  return pathname === rule.path || Boolean(rule.prefix) && pathname.startsWith(rule.path + '/')
}
function queryMatches(rule: MatchRule, params: URLSearchParams) {
  return Object.entries(rule.query ?? {}).every(([name, value]) => value === null ? !params.has(name) : params.get(name) === value)
}
const specificity = (rule: MatchRule) => rule.path.length + 100 * Object.values(rule.query ?? {}).filter(value => value !== null).length

function* walk(): Generator<{ module: NavModule; entry: NavEntry; ancestors: NavEntry[] }> {
  for (const navModule of navigationTree) for (const entry of navModule.entries) {
    yield { module: navModule, entry, ancestors: [] }
    for (const child of entry.children ?? []) yield { module: navModule, entry: child, ancestors: [entry] }
  }
}

export function findEntry(key: string): NavEntry | undefined {
  for (const { entry } of walk()) if (entry.key === key) return entry
}

/** Módulo, submódulo y registro de una dirección del panel; `null` fuera del árbol. */
export function locate(url: URLish): NavLocation | null {
  const pathname = trimSlash(url.pathname)
  const landing = navigationTree.find(module => module.landing === pathname)
  if (landing) return { module: landing, entry: null, ancestors: [], record: null }
  let best: { module: NavModule; entry: NavEntry; ancestors: NavEntry[]; rule: MatchRule; score: number } | null = null
  for (const candidate of walk()) for (const rule of candidate.entry.match) {
    if (!pathMatches(rule, pathname) || !queryMatches(rule, url.searchParams)) continue
    const score = specificity(rule)
    if (!best || score > best.score) best = { ...candidate, rule, score }
  }
  if (!best) return null
  let record: NavLocation['record'] = null
  if (best.entry.record === 'path') {
    const segment = pathname.slice(best.rule.path.length + 1).split('/')[0]
    record = segment === 'create' ? { creating: true } : recordId.test(segment) ? { id: segment } : null
  } else if (best.entry.record === 'query') {
    const id = url.searchParams.get('id')
    record = id && recordId.test(id) ? { id } : null
  }
  return { module: best.module, entry: best.entry, ancestors: best.ancestors, record }
}

/** Claves (módulos, submódulos y funciones subordinadas) visibles para una autoridad. */
export function visibleKeys(authority: NavigationAuthority): Set<string> {
  const keys = new Set<string>()
  for (const navModule of navigationTree) for (const entry of navModule.entries) {
    if (!entry.visible(authority)) continue
    keys.add(navModule.key).add(entry.key)
    for (const child of entry.children ?? []) if (child.visible(authority)) keys.add(child.key)
  }
  return keys
}

export type NavSummary = {
  key: string; title: string; href: string; secondary: boolean
  entries: { key: string; title: string; href: string; children: { key: string; title: string; href: string }[] }[]
}
/** Subárbol visible y serializable para componentes cliente y portadas. */
export function visibleTree(visible: ReadonlySet<string>): NavSummary[] {
  return navigationTree.filter(module => visible.has(module.key)).map(module => {
    const entries = module.entries.filter(entry => visible.has(entry.key)).map(entry => ({ key: entry.key, title: entry.title, href: entry.href,
      children: (entry.children ?? []).filter(child => visible.has(child.key)).map(child => ({ key: child.key, title: child.title, href: child.href })) }))
    return { key: module.key, title: module.title, href: module.landing ?? entries[0].href, secondary: Boolean(module.secondary), entries }
  })
}

const sanitizers: Record<PreservedParam, (value: string) => string | null> = {
  coleccion: value => /^[a-z][a-z0-9-]{0,63}$/.test(value) ? value : null,
  pagina: value => /^[1-9]\d{0,5}$/.test(value) ? value : null,
  q: value => {
    const trimmed = value.trim()
    return trimmed.length > 0 && trimmed.length <= 120 && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : null
  },
  categoria: value => /^\d{1,18}$/.test(value) ? value : null,
  modalidad: value => value === 'libre' || value === 'plantilla' ? value : null,
}
/** Destino de listado de una entrada con los filtros conservables saneados; nunca otros parámetros. */
function listingHref(entry: NavEntry, url: URLish, keys: readonly PreservedParam[] = entry.preserve ?? []) {
  const target = new URL(entry.href, 'http://illapa.invalid')
  for (const key of keys) {
    const raw = url.searchParams.get(key)
    const value = raw === null ? null : sanitizers[key](raw)
    if (value !== null) target.searchParams.set(key, value)
  }
  return target.pathname + target.search
}

export type Crumb = { title: string; href: string | null }
const home = (href: string | null): Crumb => ({ title: 'Inicio', href })

/**
 * Breadcrumbs de la pantalla real. Solo enlazan destinos visibles para la
 * autoridad; el último elemento es la pantalla actual y no enlaza. `recordTitle`
 * lo aporta la vista; sin él, el registro se identifica sin inventar datos.
 */
export function trail(url: URLish, visible: ReadonlySet<string>, recordTitle: string | null): Crumb[] {
  const found = locate(url)
  if (!found) return [home(trimSlash(url.pathname) === '/admin' ? null : '/admin')]
  const { module, entry, ancestors, record } = found
  const firstVisible = module.entries.find(item => visible.has(item.key))
  const moduleHref = visible.has(module.key) ? module.landing ?? firstVisible?.href ?? null : null
  if (!entry) return [home('/admin'), { title: module.title, href: null }]
  const crumbs: Crumb[] = [home('/admin'), { title: module.title, href: moduleHref }]
  for (const ancestor of ancestors) crumbs.push({ title: ancestor.title, href: visible.has(ancestor.key) ? ancestor.href : null })
  if (!record) return [...crumbs, { title: entry.title, href: null }]
  crumbs.push({ title: entry.title, href: visible.has(entry.key) ? listingHref(entry, url) : null })
  const fallback = 'creating' in record ? 'Nuevo registro' : `Registro #${record.id}`
  return [...crumbs, { title: recordTitle?.trim() || fallback, href: null }]
}

/**
 * Regreso contextual: el nivel superior autorizado más cercano de la pantalla
 * actual (de un registro, su listado con filtros saneados). Se deriva del árbol,
 * nunca del historial. `null` cuando la pantalla ya es el listado principal o la
 * portada de un módulo.
 */
export function backTarget(url: URLish, visible: ReadonlySet<string>): { title: string; href: string } | null {
  const found = locate(url)
  if (!found?.entry) return null
  const crumbs = trail(url, visible, null)
  const current = found.record ? null : found.entry.href
  for (const crumb of crumbs.slice(1, -1).reverse()) {
    if (crumb.href && crumb.href !== current) return { title: crumb.title, href: crumb.href }
  }
  const nested = found.record !== null || Boolean(found.entry.creates) || found.ancestors.length > 0
  return nested ? { title: 'Inicio', href: '/admin' } : null
}

/**
 * Dirección tras cambiar el sitio activo. En los módulos que dependen del sitio,
 * un registro abierto o una creación en curso pertenecen al sitio anterior: se
 * vuelve al listado del módulo (sin paginación). Los módulos globales y las
 * pantallas fuera del árbol se conservan.
 */
export function listingAfterSiteChange(url: URLish): string {
  const unchanged = url.pathname + (url.searchParams.size ? '?' + url.searchParams : '')
  const found = locate(url)
  if (!found?.entry || found.entry.scope !== 'site') return unchanged
  const { entry, module, record } = found
  const keep = (entry.preserve ?? []).filter(key => key !== 'pagina')
  if (entry.creates) return listingHref(module.entries[0], url, keep)
  if (entry.record === 'path') return record ? entry.href : unchanged
  return listingHref(entry, url, keep)
}
