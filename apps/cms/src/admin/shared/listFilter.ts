type PageFilter = {
  template?: number | string | null
  /** Categorías cuyas páginas también se muestran, aunque usen otra plantilla. */
  categories?: readonly (number | string)[]
  /** Solo las páginas de estas categorías; `none`, las que no tienen ninguna. */
  category?: readonly (number | string)[] | 'none'
  status?: 'draft' | 'published' | null
  review?: boolean
}

const alsoCategories = '[or][1][category][in]'
const onlyCategories = '[category][in]'
const noCategory = '[category][exists]'

/** Dirección de la lista de páginas ya filtrada. Con este anidado Payload aplica el filtro sin abrir su panel de filtros. */
export function pagesUrl({ template, categories = [], category, status, review }: PageFilter = {}): string {
  const conditions = [
    template &&
      (categories.length
        ? [`[or][0][template][equals]=${template}`, `${alsoCategories}=${categories.join(',')}`]
        : [`[template][equals]=${template}`]),
    category && [category === 'none' ? `${noCategory}=false` : `${onlyCategories}=${category.join(',')}`],
    status && [`[_status][equals]=${status}`],
    review && ['[reviewRequested][equals]=true'],
  ].filter(condition => Array.isArray(condition))
  const query = conditions.flatMap((parts, index) => parts.map(part => `where[and][${index}]${part}`)).join('&')
  return `/admin/collections/pages${query ? `?${query}` : ''}`
}

/** Dirección para crear una página, ya con los componentes de una plantilla o dentro de una categoría. */
export const newPageUrl = (templateKey?: string | null, category?: number | string | null) => {
  const query = new URLSearchParams()
  if (templateKey) query.set('template', templateKey)
  if (category) query.set('category', String(category))
  return `/admin/collections/pages/create${query.size ? `?${query}` : ''}`
}

/** Valor por el que se filtra un campo en la dirección de una lista, venga con el anidado que venga. */
export function filterValue(params: Iterable<[string, string]>, field: string): string | null {
  for (const [key, value] of params)
    if (key.startsWith('where[') && key.endsWith(`[${field}][equals]`)) return value || null
  return null
}

/** La categoría a la que `pagesUrl` limitó la lista, tal como se le pasó. */
export function onlyCategoryValue(params: Iterable<[string, string]>): string[] | 'none' | undefined {
  for (const [key, value] of params) {
    if (!key.startsWith('where[') || key.endsWith(alsoCategories)) continue
    if (key.endsWith(noCategory) && value === 'false') return 'none'
    if (key.endsWith(onlyCategories)) return value.split(',').filter(Boolean)
  }
  return undefined
}

/** Categorías que `pagesUrl` sumó al tipo de página, para conservarlas al cambiar de filtro. */
export function categoriesValue(params: Iterable<[string, string]>): string[] {
  for (const [key, value] of params)
    if (key.startsWith('where[') && key.endsWith(alsoCategories)) return value.split(',').filter(Boolean)
  return []
}
