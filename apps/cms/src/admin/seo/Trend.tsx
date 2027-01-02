'use client'
import type { Seo } from '@platform/contracts/client'
import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { numberFormat } from './format'
import { seoMessagesFor } from './messages'

const width = 720
const height = 180
const pad = { top: 12, right: 12, bottom: 24, left: 44 }

/** Tope redondo del eje: 1, 2 o 5 por una potencia de diez. */
function roundTop(value: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)))
  return [1, 2, 5, 10].map(step => step * power).find(top => top >= value) ?? value
}

/** Clics o apariciones por día. La tabla de debajo dice lo mismo sin necesidad del gráfico. */
export function Trend({ days, language }: { days: Seo['SeoDay'][]; language: string }) {
  const text = seoMessagesFor(language)
  const [metric, setMetric] = useState<'clicks' | 'impressions'>('clicks')
  const [at, setAt] = useState<number | null>(null)
  const number = numberFormat(language)
  const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const dayOf = (day: Seo['SeoDay']) => date.format(new Date(`${day.date}T00:00:00Z`))
  if (days.length < 2) return null

  const top = roundTop(Math.max(...days.map(day => day[metric])))
  const x = (index: number) => pad.left + (index * (width - pad.left - pad.right)) / (days.length - 1)
  const y = (value: number) => height - pad.bottom - (value * (height - pad.top - pad.bottom)) / top
  const line = days.map((day, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(day[metric]).toFixed(1)}`)
  const chosen = at === null ? null : days[at]

  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const inside = ((event.clientX - box.left) / box.width) * width - pad.left
    const index = Math.round((inside / (width - pad.left - pad.right)) * (days.length - 1))
    setAt(Math.min(days.length - 1, Math.max(0, index)))
  }
  const move = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    setAt(Math.min(days.length - 1, Math.max(0, (at ?? days.length - 1) + step)))
  }

  return (
    <div className="cms-results__trend">
      <div className="cms-results__switch" role="group" aria-label={text.trend}>
        {(['clicks', 'impressions'] as const).map(name => (
          <button key={name} type="button" aria-pressed={metric === name} onClick={() => setMetric(name)}>
            {text[name]}
          </button>
        ))}
        <output aria-live="polite">
          {chosen && (
            <>
              <strong>{number.format(chosen[metric])}</strong> {dayOf(chosen)}
            </>
          )}
        </output>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${text[metric]}, ${text.trend.toLowerCase()}`}
        tabIndex={0}
        onPointerMove={point}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={move}
      >
        {[0, top / 2, top].map(value => (
          <g key={value}>
            <line className="cms-results__grid" x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} />
            <text x={pad.left - 8} y={y(value) + 4} textAnchor="end">
              {number.format(value)}
            </text>
          </g>
        ))}
        {[0, Math.floor((days.length - 1) / 2), days.length - 1].map((index, order) => (
          <text key={order} x={x(index)} y={height - 6} textAnchor={(['start', 'middle', 'end'] as const)[order]}>
            {dayOf(days[index])}
          </text>
        ))}
        <path d={line.join('')} />
        {at !== null && chosen && (
          <>
            <line className="cms-results__cross" x1={x(at)} x2={x(at)} y1={pad.top} y2={height - pad.bottom} />
            <circle cx={x(at)} cy={y(chosen[metric])} r="5" />
          </>
        )}
      </svg>
      <details>
        <summary>{text.trendTable}</summary>
        <div className="cms-uses__table">
          <table>
            <thead>
              <tr>
                <th scope="col">{text.date}</th>
                <th scope="col">{text.clicks}</th>
                <th scope="col">{text.impressions}</th>
              </tr>
            </thead>
            <tbody>
              {days.map(day => (
                <tr key={day.date}>
                  <td>{dayOf(day)}</td>
                  <td>{number.format(day.clicks)}</td>
                  <td>{number.format(day.impressions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
