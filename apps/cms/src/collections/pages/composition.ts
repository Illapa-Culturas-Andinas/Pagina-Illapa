/**
 * Composición de una página a partir de su plantilla.
 *
 * La plantilla es global y solo define QUÉ componentes hay y EN QUÉ ORDEN (ranuras).
 * Cada página guarda SUS datos de cada ranura. Como el orden se resuelve al leer,
 * reordenar una plantilla cambia todas sus páginas sin reescribir ninguna.
 */
export type Slot = { id: string; component: string }
export type Block = { blockType: string; slotId?: string | null; id?: string | null; [field: string]: unknown }

/** Un bloque por ranura, en el orden de la plantilla. Conserva los datos que la página
 * ya tenía en esa ranura; una ranura nueva (o que cambió de componente) llega vacía.
 * Sin plantilla, o con una que no fija componentes, la página es libre y sus bloques se devuelven tal cual. */
export function arrange(
  blocks: readonly Block[] | null | undefined,
  slots: readonly Slot[] | null | undefined,
): Block[] {
  const own = blocks ?? []
  if (!slots?.length) return [...own]
  const bySlot = new Map<string, Block>()
  for (const block of own) if (block.slotId && !bySlot.has(block.slotId)) bySlot.set(block.slotId, block)
  return slots.map(slot => {
    const existing = bySlot.get(slot.id)
    return existing && existing.blockType === slot.component ? existing : { blockType: slot.component, slotId: slot.id }
  })
}

/** Ranuras de una plantilla tal como Payload las guarda (filas de un array). */
export function slotsOf(template: unknown): Slot[] | null {
  if (!template || typeof template !== 'object') return null
  const rows = (template as { slots?: unknown }).slots
  if (!Array.isArray(rows)) return []
  return rows.flatMap(row =>
    row && typeof row.id === 'string' && typeof row.component === 'string'
      ? [{ id: row.id, component: row.component }]
      : [],
  )
}
