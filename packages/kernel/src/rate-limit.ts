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

/** Una consulta parametrizada a PostgreSQL, como la de `pg.Pool`. */
export type LimitQuery = (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>

export interface SharedLimiterOptions extends LimiterOptions {
  /** Tabla de ventanas (`key text PRIMARY KEY, count integer, until timestamptz`), con su esquema si lo tiene. */
  table: string
  /** La consulta a la base; sin ella el límite es solo el del proceso. */
  query: LimitQuery | null
  /** Aviso de que la base no respondió: el límite sigue con la ventana del proceso. */
  failed?: (error: unknown) => void
}

/**
 * Límite de peticiones por clave compartido entre procesos: la cuenta vive en una tabla de
 * PostgreSQL, así que vale lo mismo con una réplica que con varias y sobrevive a un reinicio.
 *
 * Delante va la ventana del proceso: quien ya la agotó no llega a la base, de modo que una
 * avalancha no se convierte en escrituras. Si la base no responde, decide esa ventana.
 */
export class SharedLimiter {
  private readonly local: FixedWindowLimiter
  private readonly limit: number
  private readonly windowMs: number
  private readonly count: string
  private readonly expired: string

  constructor(private readonly options: SharedLimiterOptions) {
    if (!/^[a-z_]+(\.[a-z_]+)?$/.test(options.table)) throw new Error('Invalid limiter table')
    this.local = new FixedWindowLimiter(options)
    this.limit = options.limit
    this.windowMs = options.windowMs ?? 60_000
    // Una sola sentencia atómica: abre la ventana, la reinicia si venció o suma una petición.
    this.count = `INSERT INTO ${options.table} AS w (key, count, until)
      VALUES ($1, 1, now() + $2 * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN w.until <= now() THEN 1 ELSE w.count + 1 END,
        until = CASE WHEN w.until <= now() THEN excluded.until ELSE w.until END
      RETURNING count`
    this.expired = `DELETE FROM ${options.table} WHERE until <= now()`
  }

  /** `true` si la petición cabe en la ventana actual de su clave. */
  async allow(key: string, limit = this.limit): Promise<boolean> {
    if (!this.local.allow(key, Date.now(), limit)) return false
    const { query, failed } = this.options
    if (!query) return true
    try {
      const { rows } = await query(this.count, [key, this.windowMs])
      return Number((rows[0] as { count: unknown }).count) <= limit
    } catch (error) {
      failed?.(error)
      return true
    }
  }

  /** Borra las ventanas vencidas, para que la tabla no crezca; devuelve cuántas. */
  async purge(): Promise<number> {
    if (!this.options.query) return 0
    const result = (await this.options.query(this.expired, [])) as { rowCount?: number | null }
    return result.rowCount ?? 0
  }
}

/**
 * Origen de una petición. `X-Forwarded-For` es una lista que cada salto alarga por la derecha;
 * lo que hay a la izquierda lo puede escribir el propio cliente. Por eso se toma la IP que
 * añadió el último salto de confianza, contando desde el final, y nunca la primera.
 */
export function clientKey(headers: Headers | undefined, hops: number): string {
  const chain = (headers?.get('x-forwarded-for') ?? '')
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
  return chain[chain.length - Math.max(1, hops)] ?? 'direct'
}

/** Proxies de confianza delante del servicio (variable TRUSTED_PROXY_HOPS). Cada uno añade una IP al final de `X-Forwarded-For`. */
export const trustedProxyHops = (value: string | undefined): number => Math.max(0, Math.trunc(Number(value ?? 1)) || 0)
