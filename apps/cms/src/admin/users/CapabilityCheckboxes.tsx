'use client'

import { useField, useFormFields } from '@payloadcms/ui'
import type { JSONFieldClientProps } from 'payload'
import { capabilities, capabilityCatalog, type Capability } from '../../access/capabilities'

export function CapabilityCheckboxes({ path, readOnly }: JSONFieldClientProps) {
  const { value, setValue, showError, errorMessage } = useField<Capability[]>({ path })
  const scope = useFormFields(([fields]) => fields.scope?.value)
  const choices = capabilities.filter(capability => capabilityCatalog[capability].scope === scope)
  const groups = [...new Set(choices.map(capability => capabilityCatalog[capability].group))]
  const selected = (value ?? []).filter(capability => choices.includes(capability))
  return <fieldset aria-describedby={showError ? path + '-error' : undefined} disabled={readOnly}>
    <legend>Capacidades</legend>
    {!groups.length && <p>Seleccione el ámbito para ver sus capacidades.</p>}
    {groups.map(group => <fieldset key={group}>
      <legend>{group}</legend>
      {choices.filter(capability => capabilityCatalog[capability].group === group).map(capability =>
        <label key={capability} style={{ display: 'block' }}>
          <input type="checkbox" checked={selected.includes(capability)} onChange={event =>
            setValue(event.target.checked ? [...selected, capability] : selected.filter(item => item !== capability))} />
          {' '}{capabilityCatalog[capability].label}
        </label>)}
    </fieldset>)}
    {showError && <p id={path + '-error'} role="alert">{errorMessage}</p>}
  </fieldset>
}
