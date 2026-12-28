'use client'
import { useTranslation } from '@payloadcms/ui'
import type { DefaultCellComponentProps } from 'payload'
import { messagesFor } from '../shared/messages'
import { PageStatus } from './PageStatus'

/** Columna «Estado» de la lista de páginas. */
export function StatusCell({ cellData, rowData }: DefaultCellComponentProps) {
  const { i18n } = useTranslation()
  return <PageStatus status={cellData as string} review={rowData?.reviewRequested} text={messagesFor(i18n.language)} />
}
