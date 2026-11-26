'use client'

import { useConfig } from '@payloadcms/ui'
import Link from 'next/link'
import type { DefaultCellComponentProps } from 'payload'
import React from 'react'
import { latestVersion, recordId, siteLabel, versionLabel } from '../../declarative/form'
import { useCatalog, useDefinition } from './client'

// A custom cell replaces the default one, including its link when it is first.
function Cell({ props, children }: { props: DefaultCellComponentProps; children: React.ReactNode }) {
  const { config } = useConfig()
  const row = recordId(props.rowData)
  return props.link && row ? <Link href={`${config.routes.admin}/collections/${props.collectionSlug}/${row}`}>{children}</Link> : <span>{children}</span>
}

export function SiteCell(props: DefaultCellComponentProps) {
  const id = recordId(props.cellData)
  const catalog = useCatalog()
  const site = catalog.data?.sites.find(candidate => candidate.id === id)
  return <Cell props={props}>{site ? siteLabel(site) : id ? `Sitio #${id}` : '—'}</Cell>
}

export function DefinitionCell(props: DefaultCellComponentProps) {
  const id = recordId(props.cellData)
  const definition = useDefinition(id)
  const catalog = useCatalog()
  const site = recordId(definition.data?.site)
  const latest = catalog.data && definition.data && site ? latestVersion(catalog.data, { site, key: definition.data.key }) : undefined
  return <Cell props={props}>{definition.data ? versionLabel(definition.data, latest) : id ? `Tipo #${id}` : '—'}</Cell>
}
