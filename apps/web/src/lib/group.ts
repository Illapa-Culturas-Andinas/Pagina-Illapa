/** Tamaño de los grupos: los precios valen desde dos personas y ningún grupo pasa de doce. */
export const minPriced = 2
export const maxGroup = 12

/**
 * Precio por persona para un grupo. Cada fila del CMS dice en su texto desde cuántas personas
 * vale («Desde 2 viajeros», «3-5 viajeros»): cuenta la de mayor mínimo que el grupo alcance.
 * Sin precio (una sola persona, o filas que no dicen su mínimo), hay que cotizar.
 */
export function rateFor(rows: { label: string; price: number }[], travelers: number): number | undefined {
  if (travelers < minPriced || travelers > maxGroup) return undefined
  if (rows.length === 1) return rows[0].price
  const tiers = rows.map(row => ({ from: Number(row.label.match(/\d+/)?.[0] ?? NaN), price: row.price }))
  if (tiers.some(tier => Number.isNaN(tier.from))) return undefined
  return tiers.filter(tier => tier.from <= travelers).sort((a, b) => b.from - a.from)[0]?.price
}
