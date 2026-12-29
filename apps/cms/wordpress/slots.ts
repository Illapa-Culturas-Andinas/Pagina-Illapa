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
