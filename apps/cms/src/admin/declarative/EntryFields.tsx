'use client'

import { FieldError, useDocumentInfo, useField, useFormFields, useFormProcessing } from '@payloadcms/ui'
import type { RelationshipFieldClientComponent } from 'payload'
import React from 'react'
import { definitionChoices, latestVersion, recordId, siteLabel, versionLabel, type Catalog, type CatalogType } from '../../declarative/form'
import { useCatalog, useDefinition } from './client'
import './declarative.css'

function optionLabel(catalog: Catalog, type: CatalogType) {
  const site = catalog.sites.find(candidate => candidate.id === type.site)
  return `${site ? `${site.name} (${site.siteId})` : `Sitio #${type.site}`} — ${versionLabel(type, latestVersion(catalog, type))}`
}

/** Type and version of a record, restricted to the moves the server accepts. */
export const EntryDefinitionField: RelationshipFieldClientComponent = ({ path, readOnly }) => {
  const { value, initialValue, setValue, showError, errorMessage } = useField<unknown>({ path })
  const { id } = useDocumentInfo()
  const processing = useFormProcessing()
  const catalog = useCatalog()
  const selectedId = recordId(value)
  const savedId = id ? recordId(initialValue) : undefined
  const saved = useDefinition(savedId)
  const savedSite = recordId(saved.data?.site)
  const pinned: CatalogType | undefined = saved.data && savedSite
    ? { id: saved.data.id, site: savedSite, key: saved.data.key, version: saved.data.version, label: saved.data.label }
    : undefined
  // An existing record offers nothing until its pinned version is known.
  const choices = catalog.data && (!savedId || pinned) ? definitionChoices(catalog.data, pinned) : []
  const selected = choices.find(type => type.id === selectedId)
  const loading = catalog.loading || saved.loading
  const failure = catalog.error ?? saved.error
  const moving = pinned && selected && selected.id !== pinned.id

  return <div className="declarative declarative__field">
    <label htmlFor="declarative-definition">Tipo y versión *</label>
    <span id="declarative-definition-error"><FieldError message={errorMessage} showError={showError} /></span>
    <select id="declarative-definition" disabled={Boolean(readOnly) || processing || loading}
      aria-invalid={Boolean(showError && errorMessage) || undefined}
      aria-describedby={`declarative-definition-hint${showError && errorMessage ? ' declarative-definition-error' : ''}`}
      value={selected ? String(selected.id) : ''} onChange={event => setValue(recordId(event.target.value) ?? null)}>
      <option value="">{loading ? 'Cargando tipos…' : 'Seleccione un tipo'}</option>
      {catalog.data && choices.map(type => <option key={type.id} value={String(type.id)}>{optionLabel(catalog.data!, type)}</option>)}
    </select>
    <p className="declarative__hint" id="declarative-definition-hint">
      {savedId ? 'Un registro conserva su versión o avanza a la última del mismo tipo; no retrocede ni cambia de sitio.'
        : 'Solo aparecen las últimas versiones de sitios donde usted es editor y que admiten cambios.'}
    </p>
    {moving && <p role="status" className="declarative__notice">Al guardar, el registro pasará de v{pinned.version} a v{selected.version} y todos sus valores se validarán con la versión nueva.</p>}
    {failure && <p role="alert">{failure}</p>}
    {!loading && !failure && !savedId && !choices.length && <p>No hay tipos disponibles para crear registros.</p>}
    {catalog.data?.truncated && <p role="status">La lista de tipos está truncada; algunos no aparecen.</p>}
  </div>
}

/** The server derives the site from the definition; this only names it. */
export const EntrySiteField: RelationshipFieldClientComponent = ({ path }) => {
  const { value } = useField<unknown>({ path })
  const definitionId = useFormFields(([fields]) => recordId(fields.definition?.value))
  const definition = useDefinition(definitionId)
  const catalog = useCatalog()
  const siteId = recordId(value) ?? recordId(definition.data?.site)
  const site = catalog.data?.sites.find(candidate => candidate.id === siteId)
  return <div className="declarative declarative__field">
    <label htmlFor="declarative-entry-site">Sitio</label>
    <output id="declarative-entry-site">{site ? siteLabel(site) : siteId ? `Sitio #${siteId}` : 'Se asigna según el tipo'}</output>
    <p className="declarative__hint">Lo asigna el servidor a partir del tipo.</p>
    {catalog.error && <p role="alert">{catalog.error}</p>}
  </div>
}
