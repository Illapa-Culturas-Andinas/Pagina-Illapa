'use client'

import { FieldError, useField, useFormProcessing } from '@payloadcms/ui'
import type { RelationshipFieldClientComponent } from 'payload'
import React from 'react'
import { readAttributes, recordId, siteLabel } from '../../declarative/form'
import { useCatalog, useResource, type DefinitionDoc } from './client'
import './declarative.css'

const definitionsURL = '/api/declarative-definitions?' + new URLSearchParams({ depth: '0', limit: '500', sort: 'key' })

/** Exact type version a governance decision applies to, with its public fields
 * named. Advisory: the server checks authority, authorship and public fields. */
export const ExposureDefinitionField: RelationshipFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, showError, errorMessage } = useField<unknown>({ path })
  const processing = useFormProcessing()
  const catalog = useCatalog()
  const definitions = useResource<{ docs: DefinitionDoc[]; totalDocs: number }>(definitionsURL)
  const selected = recordId(value)
  const label = (doc: DefinitionDoc) => {
    const siteId = recordId(doc.site)
    const site = catalog.data?.sites.find(candidate => candidate.id === siteId)
    const fields = (readAttributes(doc.attributes) ?? []).filter(attribute => attribute.isPublic).map(attribute => attribute.key)
    return `${site ? siteLabel(site) : `Sitio #${siteId}`} — ${doc.label} · ${doc.key} · v${doc.version} · ${fields.length ? `públicos: ${fields.join(', ')}` : 'sin campos públicos'}`
  }
  const docs = definitions.data?.docs ?? []
  const current = docs.find(doc => doc.id === selected)
  return <div className="declarative declarative__field">
    <label htmlFor="declarative-exposure-definition">Versión del tipo *</label>
    <span id="declarative-exposure-definition-error"><FieldError message={errorMessage} showError={showError} /></span>
    {readOnly ? <output id="declarative-exposure-definition">{current ? label(current) : selected ? `Tipo #${selected}` : '—'}</output>
      : <select id="declarative-exposure-definition" disabled={processing || definitions.loading} value={current ? String(current.id) : ''}
        aria-invalid={Boolean(showError && errorMessage) || undefined} aria-describedby="declarative-exposure-definition-hint"
        onChange={event => setValue(recordId(event.target.value) ?? null)}>
        <option value="">{definitions.loading ? 'Cargando versiones…' : 'Seleccione una versión'}</option>
        {docs.map(doc => <option key={doc.id} value={String(doc.id)}>{label(doc)}</option>)}
      </select>}
    <p className="declarative__hint" id="declarative-exposure-definition-hint">
      La decisión se aplica solo a esta versión. Las demás versiones del tipo siguen privadas hasta su propia decisión.
    </p>
    {definitions.data && definitions.data.totalDocs > docs.length && <p role="status">Se muestran {docs.length} de {definitions.data.totalDocs} versiones.</p>}
    {(definitions.error ?? catalog.error) && <p role="alert">{definitions.error ?? catalog.error}</p>}
  </div>
}
