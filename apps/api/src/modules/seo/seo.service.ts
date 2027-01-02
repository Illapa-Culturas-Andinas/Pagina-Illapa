import type { Seo } from '@platform/contracts/client'
import { ApiFault } from '../../core/fault.js'
import { failure, log } from '../../core/log.js'
import { UpstreamError } from '../../core/upstream.js'
import type { Clarity } from './clarity.client.js'
import type { Analytics, SearchConsole } from './google.client.js'
import type { PageSpeed, SpeedQuery } from './pagespeed.client.js'
import { periodOf, type ReadGrant } from './seo.policy.js'

/** Las herramientas encendidas en este servidor. */
export interface SeoTools {
  search?: Pick<SearchConsole, 'search' | 'ai'>
  analytics?: Pick<Analytics, 'visits'>
  /** Una por sitio: cada proyecto de Clarity tiene su token. */
  clarity: ReadonlyMap<string, Pick<Clarity, 'behavior'>>
  speed?: Pick<PageSpeed, 'check'>
}

type Missing = Seo['SeoMissing']

const hour = 60 * 60 * 1000
/** Clarity admite 10 consultas al día: con esta espera se hacen cuatro. */
const clarityHours = 6
/** Tras un fallo se espera un poco antes de insistir, para no gastar la cuota de la fuente. */
const retryMs = 5 * 60_000
const maxRemembered = 500

/**
 * Resultados de un sitio. Lo leído se recuerda en memoria: los datos de Google cambian una vez al día y
 * así abrir el panel muchas veces no gasta cuota.
 */
export class SeoService {
  private readonly memory = new Map<string, { until: number; value: Promise<unknown> }>()

  constructor(
    private readonly tools: SeoTools,
    private readonly now: () => number = Date.now,
  ) {}

  async overview(grant: ReadGrant, days: number): Promise<Seo['SeoOverview']> {
    const { search, analytics, clarity, speed } = this.tools
    const period = periodOf(days, this.now())
    const scope = `${grant.siteId} ${grant.measured} ${days} ${period.current.to}`
    const behavior = clarity.get(grant.siteId)
    const [searched, ai, visits, used] = await Promise.all([
      this.section(search && 'on', grant.searchConsole, `search ${scope} ${grant.searchConsole}`, hour, () =>
        search!.search(grant, period),
      ),
      this.section(search && 'on', grant.searchConsole, `ai ${scope} ${grant.searchConsole}`, hour, () =>
        search!.ai(grant, period),
      ),
      this.section(analytics && 'on', grant.analytics, `visits ${scope} ${grant.analytics}`, hour, () =>
        analytics!.visits(grant, period),
      ),
      this.section(behavior && 'on', 'set', `clarity ${grant.siteId}`, clarityHours * hour, () => behavior!.behavior()),
    ])
    return {
      version: '1',
      days,
      range: period.current,
      search: searched,
      ai,
      analytics: visits,
      behavior: used,
      speed: Boolean(speed),
    }
  }

  async speed(query: SpeedQuery): Promise<Seo['SeoSpeed']> {
    const { speed } = this.tools
    if (!speed) throw new ApiFault('speed_off', 503)
    try {
      // Diez minutos: tras un arreglo se puede volver a medir enseguida.
      return await this.remember(`speed ${Object.values(query).join(' ')}`, hour / 6, 0, () => speed.check(query))
    } catch (error) {
      log().warn(failure(error), 'pagespeed unavailable')
      throw new ApiFault('speed_failed', 502)
    }
  }

  /** Una fuente: su resultado o por qué no lo hay. Nunca lanza, para que las demás se vean igual. */
  private async section<Result>(
    connected: unknown,
    property: string | undefined,
    key: string,
    ttl: number,
    read: () => Promise<Result>,
  ): Promise<Result | Missing> {
    if (!connected) return { state: 'off' }
    if (!property) return { state: 'unset' }
    try {
      return await this.remember(key, ttl, retryMs, read)
    } catch (error) {
      const denied = error instanceof UpstreamError && [401, 403, 404].includes(error.status ?? 0)
      return { state: denied ? 'denied' : 'failed' }
    }
  }

  /** Quienes piden lo mismo a la vez comparten la lectura. */
  private remember<Result>(key: string, ttl: number, failedTtl: number, read: () => Promise<Result>) {
    const now = this.now()
    const known = this.memory.get(key)
    if (known && known.until > now) return known.value as Promise<Result>
    for (const [old, { until }] of this.memory) if (until <= now) this.memory.delete(old)
    if (this.memory.size >= maxRemembered) this.memory.delete(this.memory.keys().next().value!)
    const entry = { until: now + ttl, value: read() as Promise<unknown> }
    this.memory.set(key, entry)
    entry.value.catch(error => {
      if (failedTtl) log().warn({ source: key.split(' ')[0], ...failure(error) }, 'seo source unavailable')
      entry.until = this.now() + failedTtl
    })
    return entry.value as Promise<Result>
  }
}
