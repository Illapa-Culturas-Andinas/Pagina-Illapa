/** ADR-007 §2.4 (TER-37/38/42): content profiles of unified pages.
 *
 * Vocabulary, kept distinct in code, panel and documentation:
 * - Category: classification and hierarchy of a site; owns the route prefix.
 * - Profile: the structure of the specialised data of a page (`profileData`).
 * - Template: reusable global composition of components (TER-46/47).
 * - Component: typed unit of content inside a page (`sections`).
 *
 * A profile is data: a closed list of typed field descriptors. Built-in profiles
 * are versioned code; a declarative profile is an immutable declarative
 * definition of the site (ADR-004) mapped onto the same descriptors. Neither
 * admits expressions, HTML, CSS, scripts, iframes or SQL. Pure module.
 */

type Common = {
  public?: boolean
  key: string
  label: string
  required: boolean
  description?: string
}

export type SelectOption = { value: string; label: string }

/** Values a single input holds. */
export type ScalarField =
  /** `singleLine` rejects every control character (declarative contract);
   * otherwise tab and line breaks are admitted, as in the editorial text fields. */
  | Common & { kind: 'text'; maxLength: number; singleLine: boolean }
  | Common & { kind: 'textarea'; maxLength: number }
  | Common & { kind: 'integer'; min: number; max: number }
  | Common & { kind: 'boolean' }
  /** Calendar date (YYYY-MM-DD); `timestamp` also admits a UTC ISO 8601 instant. */
  | Common & { kind: 'date'; timestamp: boolean }
  | Common & { kind: 'select'; options: readonly SelectOption[] }
  /** Public http(s) source URL without credentials; stored, never fetched. */
  | Common & { kind: 'url' }
  /** Closed Lexical document (editorial/lexical.ts). */
  | Common & { kind: 'rich' }
  /** Reference to a page of the same site. */
  | Common & { kind: 'page' }

export type ProfileField = ScalarField
  | Common & { kind: 'list'; maxRows: number; fields: readonly ScalarField[] }
  /** `allOrNothing`: once any value is present, a complete version requires all. */
  | Common & { kind: 'group'; fields: readonly ScalarField[]; allOrNothing: boolean }

/** How the canonical route of a page with this profile is derived (routing/derive.ts). */
export type ProfileRoute = 'slug' | 'home' | 'category'

export type ProfileDefinition = {
  /** Built-in profile id, or `declarative:<definition key>`. */
  key: string
  /** Value stored in `pageKind`. */
  pageKind: PageKind
  label: string
  description: string
  /** Schema version written to `profileVersion` (declarative: definition version). */
  version: number
  route: ProfileRoute
  fields: readonly ProfileField[]
  /** Declarative definition row a declarative profile is pinned to. */
  definition: number | null
}

export const builtinProfileIds = ['generic', 'home', 'institutional', 'commercial-hub', 'library',
  'tour', 'destination', 'experience', 'article', 'category-landing'] as const
export type BuiltinProfileId = typeof builtinProfileIds[number]
export const pageKinds = [...builtinProfileIds, 'declarative'] as const
export type PageKind = typeof pageKinds[number]

/** Profiles whose pages the frozen public contract v1 represents natively. */
export const v1PageKinds: readonly string[] = ['home', 'institutional', 'commercial-hub', 'library']

/** Limits of the editorial text fields (editorial/content.ts), so every value
 * the former collections accepted remains valid in its profile. */
export const editorialTextLimit = 50000
const text = (key: string, label: string, required = false, description?: string): ScalarField =>
  ({ kind: 'text', key, label, required, maxLength: editorialTextLimit, singleLine: false, ...(description ? { description } : {}) })
const area = (key: string, label: string, required = false): ScalarField => ({ kind: 'textarea', key, label, required, maxLength: editorialTextLimit })
const date = (key: string, label: string, required = false): ScalarField => ({ kind: 'date', key, label, required, timestamp: true })
const options = (values: readonly [string, string][]): SelectOption[] => values.map(([value, label]) => ({ value, label }))

/** Specialised data of the former Tours, Destinations, Experiences and Articles
 * collections, with the same keys, so their content and public v1 projection
 * move to pages without renaming (ADR-007 M2). */
const tourFields: readonly ProfileField[] = [
  { ...text('productIdentity', 'Identidad de producto', true, 'Identificador comercial estable; no cambia después de crearse.'), public: false },
  { kind: 'integer', key: 'durationDays', label: 'Duración (días)', required: true, min: 1, max: 365 },
  { kind: 'list', key: 'itinerary', label: 'Itinerario', required: false, maxRows: 100, fields: [
    { kind: 'integer', key: 'stage', label: 'Etapa', required: true, min: 1, max: 2147483647 },
    text('title', 'Título', true),
    { kind: 'rich', key: 'description', label: 'Descripción', required: true }] },
  { kind: 'list', key: 'inclusions', label: 'Inclusiones', required: false, maxRows: 100, fields: [text('item', 'Elemento', true)] },
  { kind: 'list', key: 'exclusions', label: 'Exclusiones', required: false, maxRows: 100, fields: [text('item', 'Elemento', true)] },
  { kind: 'select', key: 'difficulty', label: 'Dificultad', required: false,
    options: options([['easy', 'Fácil'], ['moderate', 'Moderada'], ['challenging', 'Exigente'], ['expert', 'Experto']]) },
  { kind: 'list', key: 'faq', label: 'Preguntas frecuentes', required: false, maxRows: 100, fields: [
    text('question', 'Pregunta', true), area('answer', 'Respuesta', true)] },
  { kind: 'group', key: 'cta', label: 'Llamada a la acción comercial', required: false, allOrNothing: true,
    description: 'Opcional. Si se completa un dato, los tres son obligatorios; solo el texto visible se publica.',
    fields: [text('label', 'Texto visible'), { ...text('commercialReference', 'Referencia comercial'), public: false },
      { ...text('verificationEvidence', 'Evidencia verificada'), public: false }] },
]

const destinationFields: readonly ProfileField[] = [
  text('geographicDescription', 'Información geográfica', true),
  { kind: 'page', key: 'parent', label: 'Destino superior', required: false,
    description: 'Página de destino de la que depende (migración de la jerarquía de Destinos). La ruta sigue a la categoría principal.' },
]

const experienceFields: readonly ProfileField[] = [text('activityIdentity', 'Identidad de actividad', true)]

const articleFields: readonly ProfileField[] = [
  text('primaryTopic', 'Tema principal', true), text('searchIntent', 'Intención de búsqueda', true), text('authorName', 'Autor', true),
  { kind: 'select', key: 'editorialKind', label: 'Tipo editorial', required: true,
    options: options([['guide', 'Guía'], ['pillar', 'Pilar'], ['cluster', 'Clúster'], ['comparison', 'Comparativa']]) },
  { kind: 'list', key: 'sources', label: 'Fuentes', required: false, maxRows: 100, fields: [
    text('label', 'Fuente', true), { kind: 'url', key: 'url', label: 'Dirección (https)', required: true }, date('consultedAt', 'Consultada el', true)] },
  date('reviewedAt', 'Revisado el'), date('contentUpdatedAt', 'Contenido actualizado el'),
]

const builtin = (key: BuiltinProfileId, label: string, description: string, fields: readonly ProfileField[] = [], route: ProfileRoute = 'slug'): ProfileDefinition =>
  ({ key, pageKind: key, label, description, version: 1, route, fields, definition: null })

export const builtinProfiles: Readonly<Record<BuiltinProfileId, ProfileDefinition>> = {
  generic: builtin('generic', 'Página genérica', 'Página compuesta solo con componentes; perfil por defecto de una categoría nueva.'),
  home: builtin('home', 'Portada', 'Portada del sitio; su ruta es siempre /.', [], 'home'),
  institutional: builtin('institutional', 'Institucional', 'Página institucional sin datos especializados.'),
  'commercial-hub': builtin('commercial-hub', 'Hub comercial', 'Página de agrupación comercial.'),
  library: builtin('library', 'Biblioteca', 'Página índice de recursos.'),
  tour: builtin('tour', 'Tour', 'Producto turístico: duración, itinerario, inclusiones y preguntas frecuentes.', tourFields),
  destination: builtin('destination', 'Destino', 'Destino geográfico con descripción y destino superior.', destinationFields),
  experience: builtin('experience', 'Experiencia', 'Actividad o experiencia identificada.', experienceFields),
  article: builtin('article', 'Artículo', 'Contenido editorial con autor, tema, intención y fuentes.', articleFields),
  'category-landing': builtin('category-landing', 'Página de categoría',
    'Página de aterrizaje de una categoría: ocupa exactamente la ruta de su categoría principal.', [], 'category'),
}

export const isBuiltinProfile = (value: unknown): value is BuiltinProfileId =>
  typeof value === 'string' && (builtinProfileIds as readonly string[]).includes(value)
export const isPageKind = (value: unknown): value is PageKind =>
  typeof value === 'string' && (pageKinds as readonly string[]).includes(value)

/** Policy key of a page profile (ADR-006/007 policy scope: site × collection × profile). */
export const declarativeProfileKey = (definitionKey: string) => `declarative:${definitionKey}`
export const profileKeyPattern = /^(?:[a-z][a-z-]{0,31}|declarative:[a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/
export function isProfileKey(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 61 || !profileKeyPattern.test(value)) return false
  return value.startsWith('declarative:') || isBuiltinProfile(value)
}
