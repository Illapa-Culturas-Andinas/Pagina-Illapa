'use client'

import { useAllFormFields, useDocumentInfo, useForm, useFormProcessing } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import React from 'react'
import { definitionProblems, describeAttribute, readAttributes } from '../../declarative/form'
import { useLatestDefinition } from './DefinitionFields'
import { ValueInput } from './ValueInput'
import './declarative.css'

/** Browser-side checks, the form a version will produce, and a starting point
 * from the latest version. It never saves; saving stays with the panel.
 */
export function DefinitionAssistant() {
  const [fields] = useAllFormFields()
  const { id } = useDocumentInfo()
  const { addFieldRow, removeFieldRow, dispatchFields, setModified } = useForm()
  const processing = useFormProcessing()
  const creating = !id
  const data = reduceFieldsToValues(fields, true) as Record<string, unknown>
  // Looking up again whenever the stated version changes keeps "copy" in step with it.
  const { latest, error } = useLatestDefinition(creating, typeof data.version === 'number' ? data.version : 0)
  const rows = Array.isArray(data.attributes) ? data.attributes.length : 0
  const problems = creating ? definitionProblems(data) : []
  const preview = readAttributes(data.attributes)
  const source = latest ? readAttributes(latest.attributes) : null

  const copy = () => {
    if (!latest || !source) return
    for (let index = rows - 1; index >= 0; index--) removeFieldRow({ path: 'attributes', rowIndex: index })
    source.forEach((attribute, index) => addFieldRow({
      path: 'attributes', schemaPath: 'declarative-definitions.attributes', rowIndex: index,
      subFieldState: Object.fromEntries(Object.entries(attribute).map(([name, value]) => [name, { value, initialValue: value, valid: true }])),
    }))
    if (!data.label) { dispatchFields({ type: 'UPDATE', path: 'label', value: latest.label }); setModified(true) }
  }

  return <section className="declarative" aria-labelledby="declarative-assistant-heading">
    <h3 id="declarative-assistant-heading">{creating ? 'Comprobación y vista previa' : 'Vista previa del formulario'}</h3>
    {latest && <div className="declarative__notice">
      <button type="button" disabled={processing || !source} onClick={copy}>
        {rows ? `Reemplazar campos con los de v${latest.version}` : `Copiar campos de v${latest.version}`}
      </button>
      <p className="declarative__hint">{source ? 'Cada versión se guarda completa. Los registros existentes conservan su versión.' : 'La última versión guardada no cumple el contrato actual y no se puede copiar.'}</p>
    </div>}
    {error && <p role="alert">{error}</p>}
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
    </fieldset> : <p className="declarative__hint">La vista previa aparece cuando todos los campos son válidos.</p>}
  </section>
}
