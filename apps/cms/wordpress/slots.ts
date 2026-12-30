import type { Slot } from '../src/collections/pages/composition.ts'

export type Placeable = { blockType: string; [field: string]: unknown }

/**
 * Reparte los componentes en las ranuras de una plantilla: cada uno en la primera libre de su tipo.
 * Los que no caben se devuelven aparte. Sin ranuras, la página es libre y se queda como está.
 */
export function placeIn<B extends { blockType: string }>(slots: readonly Slot[], blocks: readonly B[]) {
  if (!slots.length) return { blocks: [...blocks], homeless: [] as string[] }
  const free = [...slots]
  const homeless: string[] = []
  const placed = blocks.flatMap(block => {
    const index = free.findIndex(slot => slot.component === block.blockType)
    if (index >= 0) return [{ ...block, slotId: free.splice(index, 1)[0].id }]
    homeless.push(block.blockType)
    return []
  })
  return { blocks: placed, homeless }
}

type Row = { id?: string | null; component: string }

/**
 * Ranuras que le faltan a una plantilla para que quepan todos los componentes de unas páginas. Las que ya
 * tiene conservan su sitio y su orden; cada una nueva entra donde la pone la plantilla de referencia: detrás
 * del componente que allí la precede. En las páginas que ya la usaban, una ranura nueva llega vacía.
 */
export function withRoomFor(rows: readonly Row[], reference: readonly string[], pages: readonly (readonly string[])[]) {
  const result = [...rows]
  const added: string[] = []
  if (!rows.length) return { slots: result, added }
  const count = (list: readonly string[], type: string) => list.filter(item => item === type).length
  for (const type of new Set(pages.flat())) {
    const needed = Math.max(...pages.map(page => count(page, type)))
    for (
      let have = count(
        rows.map(row => row.component),
        type,
      );
      have < needed;
      have++
    ) {
      const place = reference.flatMap((item, index) => (item === type ? [index] : []))[have]
      const before = place === undefined ? [] : reference.slice(0, place)
      let position = result.length
      // El vecino más cercano de la referencia que la plantilla también tiene, en su misma aparición.
      for (let index = before.length - 1; index >= 0; index--) {
        const nth = count(before.slice(0, index + 1), before[index])
        const found = result.flatMap((row, at) => (row.component === before[index] ? [at] : []))[nth - 1]
        if (found === undefined) continue
        position = found + 1
        break
      }
      result.splice(position, 0, { component: type })
      added.push(type)
    }
  }
  return { slots: result, added }
}
