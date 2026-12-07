/** Pure helpers of the category hierarchy shown by the panel (TER-38). They
 * work on the working versions the listing returns (editorial/listing.ts) and
 * only present data: cycles, depth, cross-site parents and published routes
 * are enforced by the editorial command and PostgreSQL. */
export type TermNode = { id: string; title: string | null; slug: string | null; parent: string | null; sortOrder?: number | null }
export type TreeNode<T extends TermNode> = T & { children: TreeNode<T>[]; depth: number }

/** Forest of terms in listing order. A term whose parent is unknown here (or a
 * corrupt loop) is shown as a root, never dropped. */
export function buildTree<T extends TermNode>(rows: readonly T[]): TreeNode<T>[] {
  const nodes = new Map(rows.map(row => [row.id, { ...row, children: [] as TreeNode<T>[], depth: 0 }]))
  const roots: TreeNode<T>[] = []
  for (const node of nodes.values()) {
    const parent = node.parent ? nodes.get(node.parent) : undefined
    if (parent && !ancestorIds(nodes, node.parent).includes(node.id)) parent.children.push(node)
    else roots.push(node)
  }
  const setDepth = (list: TreeNode<T>[], depth: number) => { for (const node of list) { node.depth = depth; setDepth(node.children, depth + 1) } }
  setDepth(roots, 0)
  return roots
}

/** Ancestors of a term, nearest first; stops at a repeated term. */
function ancestorIds(byId: ReadonlyMap<string, TermNode>, start: string | null): string[] {
  const seen: string[] = []
  for (let current = start; current && !seen.includes(current); current = byId.get(current)?.parent ?? null) {
    if (!byId.has(current)) break
    seen.push(current)
  }
  return seen
}

/** A term and all of its descendants (never valid parents for it). */
export function descendantIds(rows: readonly TermNode[], id: string): Set<string> {
  const result = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const row of rows) if (row.parent && result.has(row.parent) && !result.has(row.id)) { result.add(row.id); grew = true }
  }
  return result
}

/** Route a category takes from its working ancestry and slug: `/a/b/`.
 * `null` when a segment is still unknown (a slug is derived on save). */
export function derivedRoute(rows: readonly TermNode[], parent: string | null, slug: string | null | undefined): string | null {
  return route(new Map(rows.map(row => [row.id, row])), parent, slug)
}

function route(byId: ReadonlyMap<string, TermNode>, parent: string | null, slug: string | null | undefined): string | null {
  if (!slug) return null
  const path = ancestorIds(byId, parent)
  const root = path.at(-1)
  if (parent && (!root || byId.get(root)?.parent !== null)) return null
  const segments = path.map(id => byId.get(id)?.slug).reverse()
  return segments.some(segment => !segment) ? null : '/' + [...segments, slug].join('/') + '/'
}

export function routesOf(rows: readonly TermNode[]): ReadonlyMap<string, string | null> {
  const byId = new Map(rows.map(row => [row.id, row]))
  return new Map(rows.map(row => [row.id, route(byId, row.parent, row.slug)]))
}

/** Parent choices for a term in tree order with their full path, excluding the
 * term itself and its descendants (a choice that would create a cycle). */
export function parentChoices(rows: readonly TermNode[], self: string | null): { id: string; label: string; depth: number }[] {
  const excluded = self ? descendantIds(rows, self) : new Set<string>()
  const byId = new Map(rows.map(row => [row.id, row]))
  const result: { id: string; label: string; depth: number }[] = []
  const walk = (nodes: TreeNode<TermNode>[]) => {
    for (const node of nodes) {
      if (excluded.has(node.id)) continue
      const path = [...ancestorIds(byId, node.parent).reverse().map(id => byId.get(id)?.title ?? `#${id}`), node.title ?? `#${node.id}`]
      result.push({ id: node.id, label: path.join(' › '), depth: node.depth })
      walk(node.children)
    }
  }
  walk(buildTree(rows))
  return result
}
