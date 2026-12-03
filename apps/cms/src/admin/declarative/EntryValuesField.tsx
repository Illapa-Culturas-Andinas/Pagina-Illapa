'use client'

import { FieldError, useField, useFormFields, useFormProcessing, useFormSubmitted } from '@payloadcms/ui'
import type { JSONFieldClientComponent } from 'payload'
import React, { useEffect, useRef, useState } from 'react'
import { asValues, describeAttribute, inputText, latestVersion, readAttributes, recordId, valuesReport, versionLabel, withValue, type Values } from '../../declarative/form'
import { useCatalog, useDefinition } from './client'
import { ValueInput } from './ValueInput'
import './declarative.css'

/** Typed editor for the complete `values` replacement of one definition version. */
export const EntryValuesField: JSONFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, showError, errorMessage } = useField<Values>({ path })
  const definitionId = useFormFields(([fields]) => recordId(fields.definition?.value))
  const definition = useDefinition(definitionId)
  const catalog = useCatalog()
  const submitted = useFormSubmitted()
  const processing = useFormProcessing()
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  // Remounting a control also discards text the browser holds but never reported, such as a half typed date.
  const [cleared, setCleared] = useState<ReadonlyMap<string, number>>(new Map())
  const pendingClear = useRef<string | null>(null)
  const empty = value === undefined || value === null
  // A record with only optional fields left blank still submits an object.
  useEffect(() => {
    if (definitionId && empty && !readOnly) setValue({}, true)
  }, [definitionId, empty, readOnly, setValue])
  useEffect(() => {
    if (!pendingClear.current) return
    document.getElementById(`declarative-value-${pendingClear.current}`)?.focus()
    pendingClear.current = null
  }, [cleared])

  const heading = <h3 id="declarative-values-heading">Valores</h3>
  const error = <FieldError message={errorMessage} showError={showError} />
  if (!definitionId) return <section className="declarative" aria-labelledby="declarative-values-heading">{heading}{error}<p>Seleccione un tipo y versión para ver sus campos.</p></section>
  if (!definition.data) {
    return <section className="declarative" aria-labelledby="declarative-values-heading">{heading}{error}
      {definition.error ? <p role="alert">{definition.error}</p> : <p role="status">Cargando los campos de la versión…</p>}
    </section>
  }
  const attributes = readAttributes(definition.data.attributes)
  const values = asValues(value)
  if (!attributes) {
    return <section className="declarative" aria-labelledby="declarative-values-heading">{heading}{error}
      <p role="alert">Esta definición no cumple el contrato actual y no admite edición desde el formulario.</p>
      <pre>{JSON.stringify(values, null, 2)}</pre>
    </section>
  }
  const report = valuesReport(attributes, values)
  const site = recordId(definition.data.site)
  const latest = catalog.data && site ? latestVersion(catalog.data, { site, key: definition.data.key }) : undefined
  const disabled = Boolean(readOnly) || processing
  const change = (key: string, next: unknown) => setValue(withValue(values, key, next))
  const clear = (key: string) => {
    pendingClear.current = key
    setCleared(previous => new Map(previous).set(key, (previous.get(key) ?? 0) + 1))
    change(key, undefined)
  }
  const pending = report.errors.size + report.unknown.length

  return <section className="declarative" aria-labelledby="declarative-values-heading">
    {heading}
    <p>Formulario de <strong>{versionLabel(definition.data, latest)}</strong>. Los campos opcionales sin valor se omiten.</p>
    {error}
    {attributes.map(attribute => {
      const id = `declarative-value-${attribute.key}`
      const present = Object.hasOwn(values, attribute.key)
      const current = present ? values[attribute.key] : undefined
      const problem = report.errors.get(attribute.key)
      // A blank new form is not shouted at; anything present and wrong is flagged at once.
      const visible = problem && (present || submitted || touched.has(attribute.key)) ? problem : undefined
      const textual = attribute.type === 'text' || attribute.type === 'textarea'
      return <div className="declarative__field" key={`${definitionId}-${attribute.key}`}>
        <label htmlFor={id}>{attribute.label}{attribute.required ? ' *' : ''}</label>
        <ValueInput key={cleared.get(attribute.key) ?? 0} attribute={attribute} id={id} value={current} disabled={disabled} invalid={Boolean(visible)}
          describedBy={visible ? `${id}-hint ${id}-error` : `${id}-hint`}
          onChange={next => change(attribute.key, next)}
          onBlur={() => setTouched(previous => new Set(previous).add(attribute.key))} />
        <p className="declarative__hint" id={`${id}-hint`}>{describeAttribute(attribute)}{textual ? ` · ${inputText(current).length} escritos` : ''}</p>
        {visible && <p className="declarative__error" id={`${id}-error`}>{visible}</p>}
        {visible && present && !disabled && <button type="button" onClick={() => clear(attribute.key)}>Vaciar {attribute.label}</button>}
      </div>
    })}
    {report.unknown.length > 0 && <fieldset className="declarative__orphans">
      <legend>Valores sin campo en esta versión</legend>
      <p>No se eliminan solos. Revíselos y descártelos para poder guardar.</p>
      <ul>{report.unknown.map(key => <li key={key}><code>{key}</code>: <span>{inputText(values[key])}</span>
        {!disabled && <button type="button" onClick={() => change(key, undefined)}>Descartar {key}</button>}</li>)}</ul>
    </fieldset>}
    {!readOnly && <p role="status" className="declarative__summary">
      {report.valid ? 'Valores listos para guardar. El servidor volverá a validarlos.'
        : report.total ?? `Pendiente de corregir: ${pending}. El servidor rechazará el guardado mientras tanto.`}
    </p>}
  </section>
}
