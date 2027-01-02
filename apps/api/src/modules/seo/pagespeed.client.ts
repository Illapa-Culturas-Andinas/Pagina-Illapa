import type { Seo } from '@platform/contracts/client'
import type { Upstream } from '../../core/upstream.js'
import { safeNumber } from './seo.policy.js'

export interface SpeedQuery {
  url: string
  device: 'mobile' | 'desktop'
  language: 'es' | 'en' | 'pt'
}

interface Audit {
  title?: string
  displayValue?: string
  score?: number | null
  scoreDisplayMode?: string
  numericValue?: number
  metricSavings?: Record<string, number>
}
interface Category {
  score?: number | null
  auditRefs?: { id: string; group?: string }[]
}
interface Experience {
  metrics?: Record<string, { percentile?: number; category?: string }>
  origin_fallback?: boolean
}
interface Reply {
  loadingExperience?: Experience
  lighthouseResult?: {
    finalDisplayedUrl?: string
    fetchTime?: string
    audits?: Record<string, Audit>
    categories?: Record<string, Category>
    runtimeError?: { code?: string }
  }
}

const ratings = { FAST: 'good', AVERAGE: 'improve', SLOW: 'poor' } as const
const maxFixes = 8

/** PageSpeed Insights: mide una página publicada y dice qué la frena. */
export class PageSpeed {
  constructor(
    private readonly key: string,
    private readonly upstream: Pick<Upstream, 'json'>,
  ) {}

  async check({ url, device, language }: SpeedQuery): Promise<Seo['SeoSpeed']> {
    const query = new URLSearchParams({ url, strategy: device.toUpperCase(), locale: language })
    for (const category of ['PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES', 'SEO']) query.append('category', category)
    // La clave va en una cabecera: así no queda en direcciones ni en registros.
    const reply = (await this.upstream.json(
      `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${query}`,
      { 'X-Goog-Api-Key': this.key },
    )) as Reply
    const result = reply?.lighthouseResult
    if (!result?.categories || !result.audits || result.runtimeError) throw new Error('pagespeed result')
    const { categories, audits } = result
    const score = (name: string) => {
      const value = categories[name]?.score
      return typeof value === 'number' ? Math.round(value * 100) : null
    }
    const lab = (name: string) => audits[name]?.numericValue ?? null
    return {
      version: '1',
      url,
      device,
      checkedAt: result.fetchTime ?? new Date().toISOString(),
      scores: {
        performance: score('performance'),
        accessibility: score('accessibility'),
        bestPractices: score('best-practices'),
        seo: score('seo'),
      },
      field: field(reply.loadingExperience),
      lab: {
        lcp: lab('largest-contentful-paint'),
        cls: lab('cumulative-layout-shift'),
        tbt: lab('total-blocking-time'),
      },
      fixes: fixes(categories, audits),
    }
  }
}

function field(experience: Experience | undefined): Seo['SeoSpeed']['field'] {
  const metrics = experience?.metrics
  const vital = (name: string, divisor = 1) => {
    const found = metrics?.[name]
    const rating = ratings[found?.category as keyof typeof ratings]
    return found && rating ? { value: safeNumber(found.percentile) / divisor, rating } : null
  }
  const lcp = vital('LARGEST_CONTENTFUL_PAINT_MS')
  const inp = vital('INTERACTION_TO_NEXT_PAINT')
  // Google entrega el CLS multiplicado por cien.
  const cls = vital('CUMULATIVE_LAYOUT_SHIFT_SCORE', 100)
  return lcp || inp || cls ? { source: experience?.origin_fallback ? 'origin' : 'page', lcp, inp, cls } : null
}

/** Lo que no pasa: primero lo de buscadores, luego lo que más tiempo ahorra y al final el resto. */
function fixes(categories: Record<string, Category>, audits: Record<string, Audit>): Seo['SeoSpeed']['fixes'] {
  const seen = new Set<string>()
  const failed = ['seo', 'performance', 'accessibility', 'best-practices'].flatMap((name, order) =>
    (categories[name]?.auditRefs ?? []).flatMap(({ id, group }) => {
      const audit = audits[id]
      // Las métricas ya se muestran aparte; un aviso oculto o solo informativo no es algo que arreglar.
      if (!audit?.title || seen.has(id) || group === 'metrics' || group === 'hidden') return []
      if (typeof audit.score !== 'number' || audit.score >= 0.9) return []
      seen.add(id)
      const saved = Object.values(audit.metricSavings ?? {}).reduce((sum, value) => sum + safeNumber(value), 0)
      return [{ order, saved, title: audit.title, detail: audit.displayValue ?? '' }]
    }),
  )
  return failed
    .sort((a, b) => a.order - b.order || b.saved - a.saved)
    .slice(0, maxFixes)
    .map(({ title, detail }) => ({ title, detail }))
}
