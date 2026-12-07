'use client'

import { useField, useFormFields } from '@payloadcms/ui'
import type { JSONFieldClientProps } from 'payload'
import { useEffect } from 'react'
import { capabilities, capabilityCatalog, scopeLabels, type Capability } from '../../access/capabilities'

export function CapabilityCheckboxes({ path, readOnly }: JSONFieldClientProps) {
  const { value, setValue, showError, errorMessage } = useField<Capability[]>({ path })
  const scope = useFormFields(([fields]) => fields.scope?.value)
  const choices = capabilities.filter(capability => capabilityCatalog[capability].scope === scope)
  const groups = [...new Set(choices.map(capability => capabilityCatalog[capability].group))]
  const selected = (value ?? []).filter(capability => choices.includes(capability))
  useEffect(() => {
    if (readOnly || (scope !== 'site' && scope !== 'global') || !value?.some(capability => capabilityCatalog[capability]?.scope !== scope)) return
    setValue(value.filter(capability => capabilityCatalog[capability]?.scope === scope))
  }, [readOnly, scope, setValue, value])
  return <fieldset aria-describedby={showError ? path + '-error' : undefined} disabled={readOnly}>
    <legend>Capacidades</legend>
    {!groups.length && <p>Seleccione el ámbito para ver sus capacidades.</p>}
    {groups.map(group => <fieldset key={group}>
      <legend>{group}</legend>
      {choices.filter(capability => capabilityCatalog[capability].group === group).map(capability => {
        const info = capabilityCatalog[capability]
        const detailId = `${path}-${capability}-detalle`
        return <div key={capability}>
          <label><input type="checkbox" aria-describedby={detailId} checked={selected.includes(capability)} onChange={event =>
            setValue(event.target.checked ? [...selected, capability] : selected.filter(item => item !== capability))} />
            {' '}{info.label}</label>
          <div id={detailId}>
            <p>{info.description}</p>
            <dl><dt>Ámbito</dt><dd>{scopeLabels[info.scope]}</dd>
              <dt>Acciones</dt><dd>{info.actions}</dd>
              <dt>Condiciones</dt><dd>{info.conditions}</dd></dl>
          </div>
        </div>
      })}
    </fieldset>)}
    {showError && <p id={path + '-error'} role="alert">{errorMessage}</p>}
  </fieldset>
}
