'use client'

import { FieldError, useDocumentInfo, useField, useForm, useFormFields, useFormProcessing } from '@payloadcms/ui'
import type { NumberFieldClientComponent, RelationshipFieldClientComponent, SelectFieldClientComponent } from 'payload'
import React, { useEffect, useRef, useState } from 'react'
import { recordId, siteLabel, typeLabels } from '../../declarative/form'
import { attributeTypes, definitionKeyPattern, limits } from '../../declarative/schema'
import { latestDefinitionURL, useCatalog, useResource, type DefinitionDoc } from './client'
import './declarative.css'

/** Site of a type version, named for administrators and members alike. */
export const DefinitionSiteField: RelationshipFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, showError, errorMessage } = useField<unknown>({ path })
  const processing = useFormProcessing()
  const catalog = useCatalog()
  const siteId = recordId(value)
  const sites = catalog.data?.sites ?? []
  const site = sites.find(candidate => candidate.id === siteId)
  return <div className="declarative declarative__field">
    <label htmlFor="declarative-definition-site">Sitio *</label>
    <span id="declarative-definition-site-error"><FieldError message={errorMessage} showError={showError} /></span>
    {readOnly ? <output id="declarative-definition-site">{site ? siteLabel(site) : siteId ? `Sitio #${siteId}` : '—'}</output>
      : <select id="declarative-definition-site" disabled={processing || catalog.loading} value={site ? String(site.id) : ''}
        aria-invalid={Boolean(showError && errorMessage) || undefined}
        aria-describedby={showError && errorMessage ? 'declarative-definition-site-error' : undefined}
        onChange={event => setValue(recordId(event.target.value) ?? null)}>
        <option value="">{catalog.loading ? 'Cargando sitios…' : 'Seleccione un sitio'}</option>
        {sites.map(candidate => <option key={candidate.id} value={String(candidate.id)} disabled={candidate.status === 'archived'}>{siteLabel(candidate)}</option>)}
      </select>}
    {catalog.error && <p role="alert">{catalog.error}</p>}
  </div>
}

/** Latest saved version of the site and key currently in the form. */
export function useLatestDefinition(enabled: boolean, attempt = 0) {
  const site = useFormFields(([fields]) => recordId(fields.site?.value))
  const key = useFormFields(([fields]) => typeof fields.key?.value === 'string' ? fields.key.value : '')
  const [settled, setSettled] = useState(key)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), 350)
    return () => clearTimeout(timer)
  }, [key])
  const ready = enabled && site !== undefined && settled === key && key.length <= 48 && definitionKeyPattern.test(key)
  const request = useResource<{ docs: DefinitionDoc[] }>(ready ? latestDefinitionURL(site, key) : null, attempt)
  return { pair: ready ? `${site}/${key}` : '', latest: request.data?.docs[0], known: Boolean(request.data), error: request.error }
}

/** The author states the version being created. It is proposed when the site or
 * key changes, and never recalculated behind the author's back: a form that went
 * stale is rejected by the server instead of superseding an unseen version.
 */
export const DefinitionVersionField: NumberFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, showError, errorMessage } = useField<number | null>({ path })
  const { id } = useDocumentInfo()
  const processing = useFormProcessing()
  const creating = !id && !readOnly
  const [attempt, setAttempt] = useState(0)
  const { pair, latest, known, error } = useLatestDefinition(creating, attempt)
  const proposed = useRef('')
  const next = known ? (latest?.version ?? 0) + 1 : undefined
  useEffect(() => {
    if (!pair || next === undefined) return
    const request = `${attempt} ${pair}`
    if (proposed.current === request) return
    // A version already in the form on first sight is kept as stated.
    const keep = proposed.current === '' && typeof value === 'number'
    proposed.current = request
    if (!keep) setValue(next)
  }, [pair, next, attempt, value, setValue])

  return <div className="declarative declarative__field">
    <label htmlFor="declarative-definition-version">Versión *</label>
    <span id="declarative-definition-version-error"><FieldError message={errorMessage} showError={showError} /></span>
    <input id="declarative-definition-version" type="number" min={1} max={limits.versions} step={1}
      aria-invalid={Boolean(showError && errorMessage) || undefined}
      aria-describedby={`declarative-definition-version-hint${showError && errorMessage ? ' declarative-definition-version-error' : ''}`}
      readOnly={!creating} disabled={processing} value={typeof value === 'number' ? value : ''}
      onChange={event => setValue(event.target.value === '' ? null : event.target.valueAsNumber)} />
    <p className="declarative__hint" id="declarative-definition-version-hint">
      {!creating ? 'Las versiones guardadas son inmutables.'
        : next === undefined ? 'Indique sitio y clave para proponer la versión: 1 para un tipo nuevo.'
          : latest ? `Última versión guardada: v${latest.version}. La siguiente es v${next}.` : 'No hay versiones guardadas con esta clave. La primera es v1.'}
    </p>
    {creating && next !== undefined && value !== next && <p role="status" className="declarative__notice">La versión del formulario no es la siguiente conocida.</p>}
    {creating && pair && <button type="button" disabled={processing} onClick={() => setAttempt(previous => previous + 1)}>Volver a consultar la versión</button>}
    {error && <p role="alert">{error}</p>}
  </div>
}

const constraints: Record<string, readonly string[]> = { maxLength: ['text', 'textarea'], min: ['integer'], max: ['integer'], options: ['select'] }

/** Changing the type also clears constraints that no longer apply; hidden inputs
 * would otherwise be submitted and rejected by the server.
 */
export const AttributeTypeField: SelectFieldClientComponent = ({ path: schemaName, readOnly }) => {
  const { value, setValue, showError, errorMessage, path } = useField<string | null>({ potentiallyStalePath: schemaName })
  const { dispatchFields, getField } = useForm()
  const processing = useFormProcessing()
  const id = `field-${path.replaceAll('.', '__')}`
  const change = (type: string) => {
    setValue(type || null)
    const row = path.slice(0, path.lastIndexOf('.'))
    for (const [name, types] of Object.entries(constraints)) {
      const sibling = `${row}.${name}`
      const current = getField(sibling)?.value
      if (!types.includes(type) && current !== undefined && current !== null && current !== '') {
        dispatchFields({ type: 'UPDATE', path: sibling, value: null })
      }
    }
  }
  return <div className="declarative declarative__field">
    <label htmlFor={id}>Tipo de campo *</label>
    <span id={`${id}-error`}><FieldError message={errorMessage} path={path} showError={showError} /></span>
    <select id={id} disabled={Boolean(readOnly) || processing} value={value ?? ''} onChange={event => change(event.target.value)}
      aria-invalid={Boolean(showError && errorMessage) || undefined} aria-describedby={showError && errorMessage ? `${id}-error` : undefined}>
      <option value="">Seleccione un tipo</option>
      {attributeTypes.map(type => <option key={type} value={type}>{typeLabels[type]}</option>)}
    </select>
  </div>
}
