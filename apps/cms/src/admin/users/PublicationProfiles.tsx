'use client'

import { useField } from '@payloadcms/ui'
import type { JSONFieldClientProps } from 'payload'

const labels = { generic: 'Genérica', home: 'Inicio', institutional: 'Institucional', 'commercial-hub': 'Centro comercial', library: 'Biblioteca' }

export function PublicationProfiles({ path, readOnly }: JSONFieldClientProps) {
  const { value, setValue, showError, errorMessage } = useField<string[]>({ path })
  const selected = value ?? []
  return <fieldset disabled={readOnly} aria-describedby={showError ? path + '-error' : undefined}>
    <legend>Perfiles con publicación directa</legend>
    <p>Si no selecciona un perfil, la política se aplica a todos.</p>
    {Object.entries(labels).map(([profile, label]) => <label key={profile} style={{ display: 'block' }}>
      <input type="checkbox" checked={selected.includes(profile)} onChange={event =>
        setValue(event.target.checked ? [...selected, profile] : selected.filter(value => value !== profile))} />
      {' '}{label}
    </label>)}
    {showError && <p id={path + '-error'} role="alert">{errorMessage}</p>}
  </fieldset>
}
