import type { PublicPage, PublicSite } from '@platform/contracts/content'

export type Crumb = { title: string; path: string }

/**
 * Camino de una página desde la portada, sin contarla a ella: el pilar del menú del que cuelga (por
 * su dirección o por estar en su submenú, como una selección de tours o las campañas) y su categoría. Lo comparten las migas visibles y los datos estructurados.
 */
export function trailOf(page: Pick<PublicPage, 'path' | 'category'>, menu: PublicSite['menu'] = []): Crumb[] {
  const above = (path: string) => path !== '/' && path !== page.path && page.path.startsWith(path)
  const pillar =
    menu.find(item => above(item.url)) ??
    menu.find(item => item.children.some(({ url }) => url !== '/' && page.path.startsWith(url)))
  const trail: Crumb[] = pillar ? [{ title: pillar.label, path: pillar.url }] : []
  const { category } = page
  if (category && category.path !== page.path && category.path !== pillar?.url) trail.push(category)
  return trail
}
