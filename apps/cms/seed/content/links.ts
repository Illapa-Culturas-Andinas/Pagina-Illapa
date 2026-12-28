/** Enlaces dentro de un texto de siembra: `[texto](clave)`, con la clave de una página o categoría. */
type Node = { type?: string; text?: string; children?: Node[]; [field: string]: unknown }

const pattern = /\[([^\]]+)\]\(([\w-]+)\)/g

export const hasLinks = (value: unknown): boolean => /\]\([\w-]+\)/.test(JSON.stringify(value) ?? '')

type PathOf = (key: string) => string | undefined

/** Cambia las marcas de un texto del editor por enlaces. Si la clave aún no tiene ruta, deja solo el texto. */
export const withLinks = <T extends { root: object }>(tree: T, pathOf: PathOf): T => ({
  ...tree,
  root: linked(tree.root as Node, pathOf),
})

function linked(node: Node, pathOf: PathOf): Node {
  if (!node.children) return node
  const children = node.children.flatMap((child): Node[] => {
    if (child.type !== 'text' || !child.text) return [linked(child, pathOf)]
    const parts: Node[] = []
    let from = 0
    for (const match of child.text.matchAll(pattern)) {
      const [mark, label, key] = match
      if (match.index > from) parts.push({ ...child, text: child.text.slice(from, match.index) })
      const url = pathOf(key)
      const text = { ...child, text: label }
      parts.push(
        url
          ? {
              type: 'link',
              version: 3,
              direction: 'ltr',
              format: '',
              indent: 0,
              fields: { linkType: 'custom', url, newTab: false },
              children: [text],
            }
          : text,
      )
      from = match.index + mark.length
    }
    if (from < child.text.length) parts.push({ ...child, text: child.text.slice(from) })
    return parts
  })
  return { ...node, children }
}
