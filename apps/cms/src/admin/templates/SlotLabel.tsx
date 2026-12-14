'use client'
import { useRowLabel, useTranslation } from '@payloadcms/ui'
import { componentLabels } from '../../catalog/index'
import type { AdminLanguage } from '../../shared/i18n'

/** Fila de una plantilla: «2 · Preguntas frecuentes» en vez de «Componente 02». */
export function SlotLabel() {
  const { data, rowNumber } = useRowLabel<{ component?: keyof typeof componentLabels }>()
  const { i18n } = useTranslation()
  const label = data.component
    ? (componentLabels[data.component]?.[i18n.language as AdminLanguage] ?? data.component)
    : '—'
  return (
    <span>
      {(rowNumber ?? 0) + 1} · {label}
    </span>
  )
}
