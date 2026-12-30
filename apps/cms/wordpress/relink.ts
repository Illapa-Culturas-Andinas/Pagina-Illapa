/**
 * Une las páginas que un mercado ya tenía, quizá con otra dirección, con las que se han traído de WordPress:
 * la clave que las declara versiones de la misma página (`hreflang`) y los enlaces que se quedaron apuntando a
 * direcciones del sitio anterior. Aquí se decide qué cambia; import.ts lo guarda.
 */
export type Existing = { id: number; path: string; translationKey?: string | null }
export type Moved = { from: string; to: string }

/** Página que hoy responde en una dirección del mercado, siguiendo sus redirecciones. */
export function resolver<P extends Existing>(pages: readonly P[], redirects: readonly Moved[]) {
  const byPath = new Map(pages.map(page => [page.path, page]))
  const moved = new Map(redirects.map(({ from, to }) => [from, to]))
  return (path: string): P | undefined => {
    let at = path
    for (let hop = 0; hop < 10; hop++) {
      const page = byPath.get(at)
      if (page) return page
      const next = moved.get(at)
      if (!next?.startsWith('/')) return undefined
      at = next.split(/[?#]/)[0]
    }
    return undefined
  }
}

/**
 * Clave nueva de cada página. Una sola por página y por clave: si varias publicaciones antiguas acaban en la
 * misma, gana la que conserva su dirección y, si no, la primera. La que ya comparte clave con otro mercado
 * (`shared`) la enlazó el equipo: se queda como está.
 */
export function translationKeys<P extends Existing>(
  planned: readonly { path: string; translationKey: string }[],
  resolve: (path: string) => P | undefined,
  shared: ReadonlySet<string>,
) {
  const keys = new Map<number, string>()
  const used = new Set<string>()
  const lost: string[] = []
  const targets = planned
    .filter(({ translationKey }) => shared.has(translationKey))
    .map(({ path, translationKey }) => ({ path, translationKey, page: resolve(path) }))
  for (const { page } of targets)
    if (page?.translationKey && shared.has(page.translationKey)) used.add(page.translationKey)
  const same = ({ path, page }: (typeof targets)[number]) => (page?.path === path ? 0 : 1)
  for (const { path, translationKey, page } of [...targets].sort((a, b) => same(a) - same(b))) {
    if (page?.translationKey === translationKey) continue
    const linked = page?.translationKey && shared.has(page.translationKey)
    if (!page || linked || keys.has(page.id) || used.has(translationKey)) lost.push(path)
    else {
      keys.set(page.id, translationKey)
      used.add(translationKey)
    }
  }
  return { keys, lost }
}

/**
 * Copia de unos componentes con sus direcciones cambiadas. `target` da la página de hoy de una dirección antigua, o
 * `undefined` para dejarla. Un texto que era solo la dirección antigua pasa a ser el título de esa página.
 */
export function relink<T>(value: T, target: (url: string) => { url: string; title: string } | undefined) {
  let changed = 0
  const walk = (item: unknown, key?: string): unknown => {
    if (typeof item === 'string') {
      const field =
        key === 'url' || key === 'href' ? 'url' : key === 'text' && /^https?:\/\/\S+$/.test(item) ? 'title' : null
      const next = field && target(item)?.[field]
      if (!next || next === item) return item
      changed++
      return next
    }
    if (Array.isArray(item)) return item.map(child => walk(child))
    if (!item || typeof item !== 'object') return item
    return Object.fromEntries(Object.entries(item).map(([name, child]) => [name, walk(child, name)]))
  }
  return { value: walk(value) as T, changed }
}
