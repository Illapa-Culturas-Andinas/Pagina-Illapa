type PageFilter = { template?: number | string | null; status?: 'draft' | 'published' | null; review?: boolean }

/** Dirección de la lista de páginas ya filtrada. Con este anidado Payload aplica el filtro sin abrir su panel de filtros. */
export function pagesUrl({ template, status, review }: PageFilter = {}): string {
  const conditions = [
    template && `[template][equals]=${template}`,
    status && `[_status][equals]=${status}`,
    review && '[reviewRequested][equals]=true',
  ].filter(Boolean)
  const query = conditions.map((condition, index) => `where[and][${index}]${condition}`).join('&')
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
