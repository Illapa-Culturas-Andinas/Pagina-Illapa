'use client'

import { useAllFormFields, useDocumentInfo, useForm, useFormProcessing } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import React, { useState } from 'react'
import { definitionProblems, describeAttribute, readAttributes } from '../../declarative/form'
import { useLatestDefinition } from './DefinitionFields'
import { ValueInput } from './ValueInput'
import './declarative.css'

/** Browser-side checks of the data form a version defines, and a starting point
 * from the latest version. It shows empty data controls, not a page of the site.
 * It never saves; saving stays with the panel.
 */
export function DefinitionAssistant() {
  const [fields] = useAllFormFields()
  const { id } = useDocumentInfo()
  const { getData, reset, setModified, setProcessing } = useForm()
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState('')
  const processing = useFormProcessing()
  const creating = !id
  const data = reduceFieldsToValues(fields, true) as Record<string, unknown>
  // Looking up again whenever the stated version changes keeps "copy" in step with it.
  const { latest, error } = useLatestDefinition(creating, typeof data.version === 'number' ? data.version : 0)
  const rows = Array.isArray(data.attributes) ? data.attributes.length : 0
  const problems = creating ? definitionProblems(data) : []
  const preview = readAttributes(data.attributes)
  const source = latest ? readAttributes(latest.attributes) : null

  const copy = async () => {
    if (!latest || !source || processing || copying || !creating) return
    setCopying(true)
    setCopyError('')
    setProcessing(true)
    try {
      // Payload's public reset API builds all rows and their conditional fields
      // in one server form-state request (renderAllFields), then replaces state.
      // Source attributes omit row IDs: the new version receives fresh identities.
      // Preserve unrelated edits and deliberately mark this replacement unsaved.
      const current = getData()
      await reset({ ...current, label: current.label || latest.label, attributes: structuredClone(source) })
      setModified(true)
    } catch {
      setCopyError('No se pudieron copiar los campos. Puede volver a intentarlo; la definición original permanece intacta.')
    } finally {
      setProcessing(false)
      setCopying(false)
    }
  }

  return <section className="declarative" aria-labelledby="declarative-assistant-heading">
    <h3 id="declarative-assistant-heading">{creating ? 'Comprobación de campos y formulario de datos' : 'Comprobación del formulario de datos'}</h3>
    {latest && <div className="declarative__notice">
      <button type="button" disabled={processing || copying || !source} onClick={copy} aria-busy={copying}>
        {rows ? `Reemplazar campos con los de v${latest.version}` : `Copiar campos de v${latest.version}`}
      </button>
      <p className="declarative__hint">{source ? 'Cada versión se guarda completa. Los registros existentes conservan su versión.' : 'La última versión guardada no cumple el contrato actual y no se puede copiar.'}</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    {copyError && <p role="alert">{copyError}</p>}
    {creating && <div role="status" className="declarative__summary">
      {problems.length ? <><p>Pendiente antes de guardar:</p><ul>{problems.map(problem => <li key={problem}>{problem}</li>)}</ul></>
        : <p>Sin problemas detectados. El servidor volverá a validar al guardar.</p>}
    </div>}
    {preview ? <fieldset className="declarative__preview" disabled>
      <legend>Así se editará un registro (sin datos)</legend>
      {preview.map(attribute => <div className="declarative__field" key={attribute.key}>
        <label htmlFor={`declarative-preview-${attribute.key}`}>{attribute.label}{attribute.required ? ' *' : ''}</label>
        <ValueInput attribute={attribute} id={`declarative-preview-${attribute.key}`} value={undefined} disabled onChange={() => {}} />
        <p className="declarative__hint">{describeAttribute(attribute)}</p>
      </div>)}
    </fieldset> : <p className="declarative__hint">El formulario de datos aparece cuando todos los campos son válidos.</p>}
  </section>
}
