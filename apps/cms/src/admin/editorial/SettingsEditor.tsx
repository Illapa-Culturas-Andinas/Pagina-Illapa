'use client'

import { useState, type ReactNode } from 'react'
import { settingsSections, type EditorialLocation } from '../navigation/editorialUrl'
import { Fields, type Choices, type Data, type Field } from './fields'

type SettingsSection = NonNullable<EditorialLocation['seccion']>
const sections: Record<SettingsSection, { title: string; description: string; fields: readonly string[] }> = {
  identidad: { title: 'Identidad del sitio', description: 'Nombre, lema, logotipo, favicon y tono de marca del sitio activo.',
    fields: ['title', 'tagline', 'logo', 'favicon', 'brandTone', 'externalImageHosts'] },
  menus: { title: 'Menús y navegación', description: 'Enlaces y submenús de navegación principal y del pie. Los destinos internos pertenecen al sitio activo.',
    fields: ['mainNavigation', 'footerNavigation'] },
  'encabezado-pie': { title: 'Encabezado y pie', description: 'Contenido de la cabecera y columnas de enlaces del pie. La presentación visual se controla en el código del sitio.',
    fields: ['headerMode', 'footerColumns'] },
  contacto: { title: 'Contacto y redes', description: 'Datos de contacto, WhatsApp y perfiles sociales del sitio activo.',
    fields: ['contactName', 'contactEmail', 'contactPhone', 'contactWhatsapp', 'contactAddress', 'socialLinks'] },
  seo: { title: 'SEO', description: 'Título, descripción e intención de indexación. Guardar o publicar estos ajustes no activa la indexación pública.',
    fields: ['seoTitle', 'seoDescription', 'indexIntent'] },
}
const assigned = new Set(Object.values(sections).flatMap(section => section.fields))

/** A single settings document and draft, with five URL-addressable views.
 * The full draft belongs to EditorialWorkspace. Only the current fields mount:
 * hidden required inputs cannot block a save from a different section. */
export function SettingsEditor({ section, fields, data, update, choices, readOnly, busy, generation, onSection, onSave, publication, history, relatedSearch }: {
  section: SettingsSection; fields: Field[]; data: Data; update: (data: Data) => void; choices?: Choices
  readOnly: boolean; busy: boolean; generation: number; onSection: (section: SettingsSection) => void; onSave: () => void
  publication: ReactNode; history: ReactNode; relatedSearch: ReactNode
}) {
  const [utility, setUtility] = useState<'publication' | 'history' | null>(null)
  const definition = sections[section]
  // Future server fields remain reachable until explicitly assigned to a section.
  const visible = fields.filter(field => definition.fields.includes(field.name) || section === 'identidad' && !assigned.has(field.name))
  return <>
    <nav className="editorial-tabs" aria-label="Secciones de configuración">
      {settingsSections.map(value => <button key={value} type="button" disabled={busy} aria-pressed={!utility && section === value}
        onClick={() => { setUtility(null); onSection(value) }}>{sections[value].title}</button>)}
      <button type="button" disabled={busy} aria-pressed={utility === 'publication'} onClick={() => setUtility('publication')}>Publicación</button>
      <button type="button" disabled={busy} aria-pressed={utility === 'history'} onClick={() => setUtility('history')}>Historial y dependencias</button>
    </nav>
    {!utility && <form id="editorial-form" onSubmit={event => { event.preventDefault(); onSave() }}>
      <section className="editorial-card" aria-labelledby="settings-section-title">
        <h2 id="settings-section-title">{definition.title}</h2>
        <p className="editorial-card-description">{definition.description}</p>
        <p className="editorial-hint">Elija el documento en el selector. Guardar borrador conserva los datos de todas las secciones. Para un documento nuevo, complete el nombre de marca en Identidad del sitio.</p>
        {['identidad', 'menus', 'encabezado-pie'].includes(section) && relatedSearch}
        <fieldset className="editorial-form-fields" disabled={readOnly}>
          <Fields key={`${section}-${generation}`} fields={visible} data={data} update={update} choices={choices} readOnly={readOnly} collection="site-settings" />
        </fieldset>
      </section>
    </form>}
    {utility === 'publication' && publication}
    {utility === 'history' && history}
    {/* The header's save button also works while reading publication/history. */}
    {utility && <form id="editorial-form" onSubmit={event => { event.preventDefault(); onSave() }} />}
  </>
}
