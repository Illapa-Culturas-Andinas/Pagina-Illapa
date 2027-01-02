import type { IconName } from '../nav/menu.ts'

type PageType = { key: 'tour' | 'destination' | 'blog'; icon: IconName; sections: readonly string[] }

/**
 * Tipos de página que más se cargan: se filtran con un clic en «Páginas» y se crean desde Inicio.
 * Lo traído de WordPress usa la plantilla libre, así que se reconoce por la primera parte de su dirección.
 */
export const pageTypes: readonly PageType[] = [
  { key: 'tour', icon: 'tour', sections: [] },
  {
    key: 'destination',
    icon: 'destination',
    sections: ['destinations', 'destinos', 'atractivos', 'atracoes', 'arequipa', 'bolivia', 'cusco', 'puno'],
  },
  {
    key: 'blog',
    icon: 'article',
    sections: ['blog', 'festividades', 'holidays', 'culture', 'news', 'travel-guide'],
  },
]

/** Filtro de «Páginas» para cada tipo cuya plantilla existe: la plantilla y las categorías de sus secciones. */
export function typeFilters(
  templates: readonly { id: number; key?: string | null }[],
  categories: readonly { id: number; path?: string | null }[],
) {
  return pageTypes.flatMap(({ key, sections }) => {
    const template = templates.find(item => item.key === key)
    if (!template) return []
    const inSections = categories
      .filter(({ path }) => sections.includes(path?.split('/').find(Boolean) ?? ''))
      .map(({ id }) => id)
    return [{ key, template: template.id, categories: inSections }]
  })
}
