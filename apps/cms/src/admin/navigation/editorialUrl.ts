/**
 * TER-43 · Contrato de URL del espacio editorial (`/admin/editorial`). La URL es
 * la fuente del estado navegable: recargable, compartible y coherente con atrás
 * y adelante. El sitio activo no forma parte de la URL: es una preferencia de
 * servidor que solo estrecha el alcance de las membresías.
 *
 * Parámetros (todos opcionales y saneados; un valor no válido se descarta):
 *   modulo   paginas | categorias | ajustes | heredado (por defecto paginas)
 *   coleccion  modelo dentro del módulo (p. ej. tags en categorias)
 *   vista    nuevo (formulario de creación; excluye id)
 *   id       identificador numérico del registro abierto
 *   pagina   página del listado (>= 1)
 *   estado   draft | in-review | published (filtro del listado de páginas)
 *   q        texto de búsqueda del listado (máximo 120 caracteres)
 *   seccion  identidad | menus | encabezado-pie | contacto | seo (módulo ajustes)
 *   categoria  identificador de la categoría principal (filtro del listado de páginas)
 *   modalidad  libre | plantilla (filtro del listado de páginas)
 *   padre    categoría padre propuesta al crear una subcategoría (solo con vista=nuevo)
 *
 * Páginas y Categorías muestran su listado sin `id` ni `vista`; las secciones de
 * ajustes se implementan en otra unidad sobre este mismo contrato.
 */
export const editorialModuleModels = {
  paginas: ['pages'],
  categorias: ['categories', 'tags'],
  // El módulo heredado también acoge extensiones registradas sin módulo propio.
  heredado: ['tours', 'destinations', 'experiences', 'articles'],
  ajustes: ['site-settings'],
} as const satisfies Record<string, readonly string[]>
export type EditorialModule = keyof typeof editorialModuleModels
export const editorialStates = ['draft', 'in-review', 'published'] as const
export const settingsSections = ['identidad', 'menus', 'encabezado-pie', 'contacto', 'seo'] as const
export const pageModalities = ['libre', 'plantilla'] as const
const numericId = (value: string | null) => value && /^\d{1,18}$/.test(value) ? value : null

export type EditorialLocation = {
  modulo: EditorialModule
  coleccion: string | null
  id: string | null
  vista: 'nuevo' | null
  pagina: number
  estado: (typeof editorialStates)[number] | null
  q: string | null
  seccion: (typeof settingsSections)[number] | null
  categoria: string | null
  modalidad: (typeof pageModalities)[number] | null
  padre: string | null
}

const isModule = (value: string | null): value is EditorialModule => value !== null && Object.hasOwn(editorialModuleModels, value)
const ownedElsewhere = (module: EditorialModule, model: string) => Object.entries(editorialModuleModels)
  .some(([name, models]) => name !== module && (models as readonly string[]).includes(model))

function collectionFor(module: EditorialModule, value: string | null): string | null {
  if (!value || !/^[a-z][a-z0-9-]{0,63}$/.test(value)) return null
  if (module === 'heredado') return ownedElsewhere(module, value) ? null : value
  return (editorialModuleModels[module] as readonly string[]).includes(value) ? value : null
}

export function parseEditorialLocation(params: URLSearchParams): EditorialLocation {
  const modulo = isModule(params.get('modulo')) ? params.get('modulo') as EditorialModule : 'paginas'
  const vista = params.get('vista') === 'nuevo' ? 'nuevo' : null
  const id = params.get('id')
  const pagina = Number(params.get('pagina'))
  const estado = params.get('estado')
  const seccion = params.get('seccion')
  const q = params.get('q')?.trim() ?? ''
  const modalidad = params.get('modalidad')
  return {
    modulo,
    coleccion: collectionFor(modulo, params.get('coleccion')),
    id: !vista && id && /^\d{1,18}$/.test(id) ? id : null,
    vista,
    pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 99999 ? pagina : 1,
    estado: (editorialStates as readonly string[]).includes(estado ?? '') ? estado as EditorialLocation['estado'] : null,
    q: q.length > 0 && q.length <= 120 && !/[\u0000-\u001f\u007f]/.test(q) ? q : null,
    seccion: modulo === 'ajustes' && (settingsSections as readonly string[]).includes(seccion ?? '') ? seccion as EditorialLocation['seccion'] : null,
    categoria: modulo === 'paginas' ? numericId(params.get('categoria')) : null,
    modalidad: modulo === 'paginas' && (pageModalities as readonly string[]).includes(modalidad ?? '') ? modalidad as EditorialLocation['modalidad'] : null,
    padre: modulo === 'categorias' && vista ? numericId(params.get('padre')) : null,
  }
}

/** Dirección canónica de un estado editorial, con orden de parámetros estable. */
export function editorialHref(state: Partial<EditorialLocation> & { modulo: EditorialModule }): string {
  const params = new URLSearchParams({ modulo: state.modulo })
  if (state.coleccion) params.set('coleccion', state.coleccion)
  if (state.vista) params.set('vista', state.vista)
  if (state.seccion) params.set('seccion', state.seccion)
  if (state.estado) params.set('estado', state.estado)
  if (state.categoria) params.set('categoria', state.categoria)
  if (state.modalidad) params.set('modalidad', state.modalidad)
  if (state.pagina && state.pagina > 1) params.set('pagina', String(state.pagina))
  if (state.q) params.set('q', state.q)
  if (state.padre && state.vista) params.set('padre', state.padre)
  if (state.id && !state.vista) params.set('id', state.id)
  return '/admin/editorial?' + params
}
