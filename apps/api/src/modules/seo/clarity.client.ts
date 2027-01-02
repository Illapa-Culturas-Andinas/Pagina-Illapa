import type { Seo } from '@platform/contracts/client'
import type { Upstream } from '../../core/upstream.js'
import { safeNumber } from './seo.policy.js'

/** Clarity solo entrega los últimos tres días. */
const days = 3

interface Metric {
  metricName?: string
  information?: Record<string, unknown>[]
}

/** Microsoft Clarity: cómo se usa la web. Su API admite 10 consultas al día por proyecto. */
export class Clarity {
  constructor(
    private readonly token: string,
    private readonly upstream: Pick<Upstream, 'json'>,
  ) {}

  async behavior(): Promise<Seo['SeoBehavior']> {
    const reply = await this.upstream.json(
      `https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=${days}`,
      { Authorization: `Bearer ${this.token}` },
    )
    if (!Array.isArray(reply)) throw new Error('clarity metrics')
    // Los nombres llegan con y sin espacios, y con mayúsculas distintas según la métrica.
    const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '')
    const found = new Map(
      (reply as Metric[]).map(({ metricName, information }) => [
        plain(metricName ?? ''),
        new Map(Object.entries(information?.[0] ?? {}).map(([name, value]) => [plain(name), value])),
      ]),
    )
    const value = (metric: string, field: string) => {
      const raw = found.get(metric)?.get(field)
      return raw === undefined || raw === null ? null : safeNumber(raw)
    }
    const share = (...names: string[]) =>
      names.map(name => value(name, 'sessionswithmetricpercentage')).find(number => number !== null) ?? null
    return {
      state: 'ok',
      days,
      sessions: value('traffic', 'totalsessioncount') ?? 0,
      scrollDepth: value('scrolldepth', 'averagescrolldepth'),
      deadClicks: share('deadclickcount', 'deadclicks'),
      rageClicks: share('rageclickcount', 'rageclicks'),
      quickBacks: share('quickbackclick', 'quickbackclickcount'),
      scriptErrors: share('scripterrorcount', 'scripterrors'),
    }
  }
}
