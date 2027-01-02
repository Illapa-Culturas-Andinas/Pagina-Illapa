import { idOf } from '../../shared/access.ts'

export type Category = {
  id: number
  title: string
  path?: string | null
  parent?: number | { id: number } | null
}
export type CategoryNode = {
  id: number
  title: string
  path: string
  /** Páginas suyas y de sus subcategorías. */
  pages: number
  /** Ella y todas las que tiene dentro. */
  ids: number[]
  children: CategoryNode[]
}

/** Las categorías de un sitio, cada una con sus subcategorías dentro y en orden alfabético. */
export function categoryTree(
  categories: readonly Category[],
  pagesOf: ReadonlyMap<number, number> = new Map(),
): CategoryNode[] {
  const known = new Set(categories.map(({ id }) => id))
  const inside = new Map<number | null, Category[]>()
  for (const category of categories) {
    const parent = idOf(category.parent)
    const key = parent && known.has(parent) ? parent : null
    inside.set(key, [...(inside.get(key) ?? []), category])
  }
  const placed = new Set<number>()
  const nodesOf = (list: readonly Category[]): CategoryNode[] =>
    [...list]
      .sort((one, other) => one.title.localeCompare(other.title))
      .flatMap(({ id, title, path }) => {
        if (placed.has(id)) return []
        placed.add(id)
        const children = nodesOf(inside.get(id) ?? [])
        return {
          id,
          title,
          path: path ?? '',
          pages: children.reduce((sum, child) => sum + child.pages, pagesOf.get(id) ?? 0),
          ids: [id, ...children.flatMap(child => child.ids)],
          children,
        }
      })
  const tree = nodesOf(inside.get(null) ?? [])
  // Dos categorías metidas una dentro de la otra no cuelgan de ninguna raíz: se muestran igual.
  for (const category of categories) tree.push(...nodesOf([category]))
  return tree
}

/** De la categoría de primer nivel a la indicada: «Tours», «Trekking». Vacío si no está. */
export function trailTo(tree: readonly CategoryNode[], id: number | null | undefined): CategoryNode[] {
  const top = id ? tree.find(node => node.ids.includes(id)) : undefined
  if (!top) return []
  return top.id === id ? [top] : [top, ...trailTo(top.children, id)]
}

/** El árbol sin una categoría ni lo que tiene dentro: dónde se la puede meter. */
export const without = (tree: readonly CategoryNode[], id: number | null | undefined): CategoryNode[] =>
  tree.filter(node => node.id !== id).map(node => ({ ...node, children: without(node.children, id) }))

const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Lo que coincide con la búsqueda. Si coincide una categoría, salen todas sus subcategorías. */
export function search(tree: readonly CategoryNode[], words: string): CategoryNode[] {
  const wanted = plain(words.trim())
  if (!wanted) return [...tree]
  return tree.flatMap(node => {
    if (plain(`${node.title} ${node.path}`).includes(wanted)) return [node]
    const children = search(node.children, wanted)
    return children.length ? [{ ...node, children }] : []
  })
}
