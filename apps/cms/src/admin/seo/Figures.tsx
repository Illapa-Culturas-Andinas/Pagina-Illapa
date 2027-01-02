import type { Seo } from '@platform/contracts/client'
import { numberFormat } from './format'
import { seoMessagesFor } from './messages'

/** Un número con su cambio. Un puesto mejora cuando baja. */
function Figure({
  label,
  value,
  before,
  language,
  lowerIsBetter,
}: {
  label: string
  value: number
  before: number
  language: string
  lowerIsBetter?: boolean
}) {
  const text = seoMessagesFor(language)
  const number = numberFormat(language, lowerIsBetter ? 1 : 0)
  const same = number.format(value) === number.format(before)
  const better = lowerIsBetter ? value < before : value > before
  // Sin datos antes o ahora no hay un cambio que contar.
  const compared = before > 0 && value > 0
  return (
    <li>
      <span>{label}</span>
      <strong>{lowerIsBetter && !value ? '—' : number.format(value)}</strong>
      {compared && (
        <small data-trend={same ? undefined : better ? 'up' : 'down'}>
          {same ? text.noChange : `${better ? '▲' : '▼'} ${text.before} ${number.format(before)}`}
        </small>
      )}
    </li>
  )
}

/** Los números principales de las fuentes que responden; nada si no responde ninguna. */
export function Figures({ overview, language }: { overview: Seo['SeoOverview']; language: string }) {
  const text = seoMessagesFor(language)
  const { search, ai, analytics } = overview
  const figures = [
    ...(search.state === 'ok'
      ? [
          { label: text.clicks, value: search.totals.clicks, before: search.previous.clicks },
          { label: text.impressions, value: search.totals.impressions, before: search.previous.impressions },
          {
            label: text.position,
            value: search.totals.position,
            before: search.previous.position,
            lowerIsBetter: true,
          },
        ]
      : []),
    ...(ai.state === 'ok'
      ? [{ label: text.aiShown, value: ai.totals.impressions, before: ai.previous.impressions }]
      : []),
    ...(analytics.state === 'ok'
      ? [{ label: text.visits, value: analytics.totals.sessions, before: analytics.previous.sessions }]
      : []),
  ]
  if (!figures.length) return null
  return (
    <ul className="cms-results__figures">
      {figures.map(figure => (
        <Figure key={figure.label} language={language} {...figure} />
      ))}
    </ul>
  )
}
