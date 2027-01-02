type PageFilter = {
  template?: number | string | null
  /** Categorías cuyas páginas también se muestran, aunque usen otra plantilla. */
  categories?: readonly (number | string)[]
  status?: 'draft' | 'published' | null
  review?: boolean
}

const alsoCategories = '[or][1][category][in]'

/** Dirección de la lista de páginas ya filtrada. Con este anidado Payload aplica el filtro sin abrir su panel de filtros. */
export function pagesUrl({ template, categories = [], status, review }: PageFilter = {}): string {
  const conditions = [
    template &&
      (categories.length
        ? [`[or][0][template][equals]=${template}`, `${alsoCategories}=${categories.join(',')}`]
        : [`[template][equals]=${template}`]),
    status && [`[_status][equals]=${status}`],
    review && ['[reviewRequested][equals]=true'],
  ].filter(condition => Array.isArray(condition))
  const query = conditions.flatMap((parts, index) => parts.map(part => `where[and][${index}]${part}`)).join('&')
  return `/admin/collections/pages${query ? `?${query}` : ''}`
}

/** Dirección para crear una página; con la clave de una plantilla, nace ya con sus componentes. */
export const newPageUrl = (templateKey?: string | null) =>
  `/admin/collections/pages/create${templateKey ? `?template=${encodeURIComponent(templateKey)}` : ''}`

/** Valor por el que se filtra un campo en la dirección de una lista, venga con el anidado que venga. */
export function filterValue(params: Iterable<[string, string]>, field: string): string | null {
  for (const [key, value] of params)
    if (key.startsWith('where[') && key.endsWith(`[${field}][equals]`)) return value || null
  return null
}

/** Categorías que `pagesUrl` sumó al tipo de página, para conservarlas al cambiar de filtro. */
export function categoriesValue(params: Iterable<[string, string]>): string[] {
  for (const [key, value] of params)
    if (key.startsWith('where[') && key.endsWith(alsoCategories)) return value.split(',').filter(Boolean)
  return []
}
