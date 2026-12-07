'use client'

import React, { useEffect, useRef, useState } from 'react'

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
const optionLabel = (profile: PanelProfile<unknown>) => profile.pageKind === 'declarative' ? `Declarativo: ${profile.label}` : profile.label

/** Profile declared by the page data (generic when absent). */
export function currentProfile<F>(profiles: PanelProfile<F>[], data: Data): PanelProfile<F> | undefined {
  const kind = typeof data.pageKind === 'string' ? data.pageKind : 'generic'
  return profiles.find(profile => optionKey(profile) === (kind === 'declarative' ? `declarative#${data.profileDefinition}` : kind))
}

/** Whether specialised data holds anything an editor wrote (empty strings,
 * empty lists and nulls do not count). */
export function hasProfileData(value: unknown): boolean {
  if (value == null || value === '') return false
  if (Array.isArray(value)) return value.some(hasProfileData)
  if (typeof value === 'object') return Object.values(value).some(hasProfileData)
  return true
}

/** ADR-007 §2.4 · Selector of the data profile of a page, in its general
 * information. The profile is chosen on the page; categories never impose it.
 * Changing a profile that already holds specialised data requires an explicit
 * confirmation, because the structures differ and the data is emptied.
 * Presentation only: the server resolves the profile, validates `profileData`
 * and fixes its version; nothing here is a security boundary. */
export function ProfileSelector<F>({ profiles, data, update, readOnly }: {
  profiles: PanelProfile<F>[]
  data: Data
  update: (next: Data) => void
  readOnly: boolean
}) {
  const current = currentProfile(profiles, data)
  const [pending, setPending] = useState<PanelProfile<F> | null>(null)
  const keep = useRef<HTMLButtonElement | null>(null)
  const select = useRef<HTMLSelectElement | null>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (pending) keep.current?.focus()
    else if (restoreFocus.current) {
      restoreFocus.current = false
      select.current?.focus()
    }
  }, [pending])
  const apply = (next: PanelProfile<F>) => update({ ...data, pageKind: next.pageKind, profileDefinition: next.definition, profileData: null })
  const choose = (value: string) => {
    const next = profiles.find(profile => optionKey(profile) === value)
    if (!next || next === current) return
    if (hasProfileData(data.profileData)) setPending(next)
    else apply(next)
  }
  const close = (confirmed: boolean) => {
    if (confirmed && pending) apply(pending)
    restoreFocus.current = true
    setPending(null)
  }
  return <section className="editorial-profile" aria-labelledby="profile-heading" data-testid="profile-section">
    <h3 id="profile-heading">Perfil de datos</h3>
    <p className="field-description">El perfil define qué datos especializados tiene la página (por ejemplo, duración e itinerario de un tour).
      La categoría solo clasifica la página y fija el inicio de su ruta; la plantilla y los componentes organizan su contenido.</p>
    <div className="editorial-field">
      <label htmlFor="page-profile">Perfil de contenido *</label>
      <select ref={select} id="page-profile" value={current ? optionKey(current) : ''} disabled={readOnly || pending !== null} aria-describedby="page-profile-description"
        onChange={event => choose(event.target.value)}>
        {!current && <option value="">Perfil no disponible</option>}
        {profiles.map(profile => <option key={optionKey(profile)} value={optionKey(profile)}>{optionLabel(profile as PanelProfile<unknown>)}</option>)}
      </select>
      <p id="page-profile-description" className="field-description">
        {current ? `${current.description} ${routeHint[current.route]}` : 'Seleccione un perfil.'}
        {current && current.fields.length > 0 ? ' Sus datos se editan en «Datos especializados».' : ' Este perfil no tiene datos especializados.'}
      </p>
    </div>
    {pending && <div role="alertdialog" aria-modal="false" aria-labelledby="profile-change-title" aria-describedby="profile-change-description" className="editorial-confirmation"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close(false) } }}>
      <h4 id="profile-change-title">Cambiar el perfil de datos</h4>
      <p id="profile-change-description">La página tiene datos especializados de {current ? `«${current.label}»` : 'un perfil anterior'}. Cambiar a «{pending.label}» los vacía, porque cada perfil
        tiene una estructura distinta. Hasta que guarde el borrador puede recargar la versión guardada para recuperarlos.</p>
      <div className="editorial-actions">
        <button type="button" className="editorial-button" onClick={() => close(true)}>Cambiar y vaciar los datos</button>
        <button ref={keep} type="button" className="editorial-button editorial-button--primary" onClick={() => close(false)}>Mantener el perfil actual</button>
      </div>
    </div>}
  </section>
}

/** Specialised data of the page profile, shown only when the profile has any. */
export function ProfileData<F>({ profiles, data, update, renderFields }: {
  profiles: PanelProfile<F>[]
  data: Data
  update: (next: Data) => void
  renderFields: (fields: F[], value: Data, update: (next: Data) => void) => React.ReactNode
}) {
  const current = currentProfile(profiles, data)
  if (!current || current.fields.length === 0) return null
  return <fieldset className="editorial-profile-data" data-testid="profile-data">
    <legend>Datos de {current.label}</legend>
    <p className="field-description">{current.description}</p>
    {renderFields(current.fields, (data.profileData && typeof data.profileData === 'object' ? data.profileData : {}) as Data,
      next => update({ ...data, profileData: next }))}
  </fieldset>
}
