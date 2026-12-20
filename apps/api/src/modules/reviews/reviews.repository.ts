import type { ReviewsPage } from './reviews.contract.js'

/**
 * Copia temporal de una respuesta, solo en la memoria del proceso. Nunca se escribe en disco ni
 * en la base de datos: las condiciones de las fuentes no dejan guardar reseñas. Solo se usa con la
 * fuente cuyo contrato autorice una copia breve.
 */
export class ReviewsMemory {
  private readonly pages = new Map<string, { page: ReviewsPage; until: number }>()

  constructor(
    private readonly capacity = 200,
    private readonly now: () => number = Date.now,
  ) {}

  read(key: string): ReviewsPage | undefined {
    const entry = this.pages.get(key)
    if (entry && entry.until > this.now()) return entry.page
    this.pages.delete(key)
    return undefined
  }

  keep(key: string, page: ReviewsPage, seconds: number): void {
    if (this.pages.size >= this.capacity) this.pages.delete(this.pages.keys().next().value!)
    this.pages.set(key, { page, until: this.now() + seconds * 1000 })
  }
}
