'use client'
import { useRowLabel, useTranslation } from '@payloadcms/ui'
import { componentLabels } from '../../catalog/index'
import { blockHints } from './blockHints'
import type { AdminLanguage } from '../../shared/i18n'

type BlockData = { blockType?: keyof typeof componentLabels; heading?: string; hidden?: boolean }

/** Cabecera de un componente en el editor de página: «2 · Datos del tour — título». */
export function BlockLabel() {
  const { data, rowNumber } = useRowLabel<BlockData>()
  const { i18n } = useTranslation()
  const label = data.blockType
    ? (componentLabels[data.blockType]?.[i18n.language as AdminLanguage] ?? data.blockType)
    : ''
  const hint = data.blockType && blockHints[data.blockType]?.[i18n.language as AdminLanguage]
  return (
    <span className="cms-block-label" data-hidden={data.hidden ? 'true' : undefined}>
      <span className="cms-block-label__number">{(rowNumber ?? 0) + 1}</span>
      <strong>{label}</strong>
      {(data.heading || hint) && <span className="cms-block-label__heading">{data.heading || hint}</span>}
    </span>
  )
}
