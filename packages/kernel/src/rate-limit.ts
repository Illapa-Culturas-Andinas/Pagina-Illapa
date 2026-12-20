export interface LimiterOptions {
  /** Peticiones admitidas por clave en cada ventana. */
  limit: number
  /** Duración de la ventana; por defecto, un minuto. */
  windowMs?: number
  /** Claves distintas que se recuerdan a la vez; por defecto, 10 000. */
  capacity?: number
}

/**
 * Límite de peticiones por clave con ventana fija, en memoria del proceso. La ventana de una
 * clave empieza con su primera petición. El mapa nunca crece sin tope: al llenarse se descartan
 * las ventanas vencidas y, si aun así no cabe una clave nueva, se rechaza.
 */
export class FixedWindowLimiter {
  private readonly windows = new Map<string, { count: number; until: number }>()
  private readonly limit: number
  private readonly windowMs: number
  private readonly capacity: number

  constructor(options: LimiterOptions) {
    this.limit = options.limit
    this.windowMs = options.windowMs ?? 60_000
    this.capacity = options.capacity ?? 10_000
  }

  /** `true` si la petición cabe en la ventana actual de su clave. */
  allow(key: string, now = Date.now(), limit = this.limit): boolean {
    let current = this.windows.get(key)
    if (current && current.until <= now) {
      this.windows.delete(key)
      current = undefined
    }
    if (!current) {
      if (this.windows.size >= this.capacity) {
        for (const [other, window] of this.windows) if (window.until <= now) this.windows.delete(other)
        if (this.windows.size >= this.capacity) return false
      }
      current = { count: 0, until: now + this.windowMs }
      this.windows.set(key, current)
    }
    return ++current.count <= limit
  }
}
