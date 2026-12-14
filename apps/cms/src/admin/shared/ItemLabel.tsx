'use client'
import { useRowLabel } from '@payloadcms/ui'

const candidates = [
  'title',
  'question',
  'label',
  'name',
  'author',
  'text',
  'value',
  'network',
  'cells',
  'from',
] as const

/** Fila de una lista (días, preguntas, enlaces…): muestra su contenido, no «Día 01». */
export function ItemLabel() {
  const { data, rowNumber } = useRowLabel<Record<string, unknown>>()
  const text = candidates.map(key => data?.[key]).find(value => typeof value === 'string' && value.trim()) as
    string | undefined
  return (
    <span className="cms-block-label">
      <span className="cms-block-label__number">{(rowNumber ?? 0) + 1}</span>
      <span className="cms-block-label__heading">{text ?? '—'}</span>
    </span>
  )
}
