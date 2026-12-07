'use client'

import React from 'react'

type Data = Record<string, unknown>
/** Panel description of a profile (profiles/client.ts ClientProfile). */
export type PanelProfile<F> = {
  key: string
  pageKind: string
  definition: number | null
  label: string
  description: string
  route: 'slug' | 'home' | 'category'
  fields: F[]
}

const routeHint: Record<PanelProfile<unknown>['route'], string> = {
  slug: 'La ruta se deriva de la categoría principal y del slug.',
  home: 'La ruta es siempre la portada del sitio (/).',
  category: 'La página ocupa exactamente la ruta de su categoría principal.',
}

const optionKey = (profile: { pageKind: string; definition: number | null }) =>
  profile.pageKind === 'declarative' ? `declarative#${profile.definition}` : profile.pageKind

/** ADR-007 §2.4: the profile of a page and its specialised data, edited in the
 * Pages module. Presentation only: the server resolves the profile, validates
 * `profileData` and fixes its version; nothing here is a security boundary.
 * Changing the profile empties the profile data (the structures differ). */
export function ProfileSection<F>({ profiles, data, update, readOnly, renderFields, categoryProfiles }: {
  profiles: PanelProfile<F>[]
  data: Data
  update: (next: Data) => void
  readOnly: boolean
  renderFields: (fields: F[], value: Data, update: (next: Data) => void) => React.ReactNode
  categoryProfiles?: Record<string, string>
}) {
  const kind = typeof data.pageKind === 'string' ? data.pageKind : 'generic'
  const current = profiles.find(profile => optionKey(profile) === (kind === 'declarative' ? `declarative#${data.profileDefinition}` : kind))
  const suggested = data.primaryCategory != null ? categoryProfiles?.[String(data.primaryCategory)] : undefined
  const choose = (value: string) => {
    const next = profiles.find(profile => optionKey(profile) === value)
    if (!next) return
    update({ ...data, pageKind: next.pageKind, profileDefinition: next.definition, profileData: null })
  }
  return <section className="editorial-profile" aria-labelledby="profile-heading" data-testid="profile-section">
    <h3 id="profile-heading">Perfil y datos especializados</h3>
    <p className="field-description">El perfil define la estructura de los datos de la página. La categoría clasifica y ordena (y fija el inicio de la ruta);
      la plantilla compone componentes reutilizables; cada componente es una unidad tipada de contenido.</p>
    <div className="editorial-field">
      <label htmlFor="page-profile">Perfil de contenido *</label>
      <select id="page-profile" value={current ? optionKey(current) : ''} disabled={readOnly} aria-describedby="page-profile-description"
        onChange={event => choose(event.target.value)}>
        {!current && <option value="">Perfil no disponible</option>}
        {profiles.map(profile => <option key={optionKey(profile)} value={optionKey(profile)}>{profile.pageKind === 'declarative' ? `Declarativo: ${profile.label}` : profile.label}</option>)}
      </select>
      <p id="page-profile-description" className="field-description">
        {current ? `${current.description} ${routeHint[current.route]}` : 'Seleccione un perfil.'}
        {suggested && suggested !== kind ? ` La categoría principal sugiere el perfil «${profiles.find(profile => profile.key === suggested)?.label ?? suggested}».` : ''}
        {' '}Cambiar de perfil vacía los datos especializados.
      </p>
    </div>
    {current && current.fields.length > 0 && <fieldset className="editorial-profile-data" data-testid="profile-data">
      <legend>Datos de {current.label}</legend>
      {renderFields(current.fields, (data.profileData && typeof data.profileData === 'object' ? data.profileData : {}) as Data,
        next => update({ ...data, profileData: next }))}
    </fieldset>}
  </section>
}
