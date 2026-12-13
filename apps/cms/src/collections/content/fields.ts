import type { Field } from 'payload'
import { commonFields, contentReference, contentTypes, list, relation, rich, text, type ContentType } from './fieldGroups.ts'
import { sectionFields } from './blocks.ts'
import { builtinProfiles, pageKinds } from '../../profiles/model.ts'

export { contentTypes, type ContentType } from './fieldGroups.ts'
export { proseBlock, selectionBlock } from './blocks.ts'
export const taxonomyTypes = ['categories', 'tags'] as const
export const editorialTypes = [...contentTypes, ...taxonomyTypes] as const
/** `pageKind` values: built-in profiles plus `declarative` (profiles/model.ts). */
export const pageProfiles = pageKinds.map(value => ({ value, label: value === 'declarative' ? 'Perfil declarativo' : builtinProfiles[value].label }))

export type EditorialType = typeof editorialTypes[number]
export const isTaxonomy = (type: string) => taxonomyTypes.some(taxonomy => taxonomy === type)

// Each type owns its fields; the common contract and workflow do not branch on a slug.
const typeFields: Record<ContentType, () => Field[]> = {
  tours: () => [text('productIdentity', true),
    { name: 'durationDays', type: 'number', required: true, min: 1, max: 365 },
    list('itinerary', [{ name: 'stage', type: 'number', required: true, min: 1 }, text('title', true), rich('description')]),
    list('inclusions', [text('item', true)]), list('exclusions', [text('item', true)]),
    { name: 'difficulty', type: 'select', options: ['easy', 'moderate', 'challenging', 'expert'] },
    list('faq', [text('question', true), { name: 'answer', type: 'textarea', required: true }]),
    { name: 'cta', type: 'group', fields: [text('label'), text('commercialReference'), text('verificationEvidence')] }],
  destinations: () => [relation('parent', 'destinations', false), text('geographicDescription', true)],
  experiences: () => [text('activityIdentity', true)],
  articles: () => [text('primaryTopic', true), text('searchIntent', true), text('authorName', true),
    { name: 'editorialKind', type: 'select', required: true, options: ['guide', 'pillar', 'cluster', 'comparison'] },
    list('sources', [text('label', true), text('url', true), { name: 'consultedAt', type: 'date', required: true }]),
    { name: 'reviewedAt', type: 'date' }, { name: 'contentUpdatedAt', type: 'date' }],
  // ADR-007 §2.4–2.5: the unified page owns a slug and a primary category; the
  // server derives `pathname` from them (routing/derive.ts), never the editor.
  pages: () => [{ name: 'pageKind', label: 'Perfil de contenido', type: 'select', required: true, defaultValue: 'generic', options: [...pageProfiles] },
    // ADR-007 §2.4 (TER-37/42): the profile structures `profileData`; the server
    // resolves the definition (built-in, or the pinned declarative version of the
    // same site), validates the data (profiles/validate.ts) and fixes the version.
    { name: 'profileDefinition', label: 'Perfil declarativo', type: 'relationship', relationTo: 'declarative-definitions', hasMany: false,
      custom: { illapaProfileDefinition: true } },
    { name: 'profileVersion', label: 'Versión del perfil', type: 'number', admin: { readOnly: true } },
    { name: 'profileData', label: 'Datos del perfil', type: 'json', custom: { illapaProfileData: true } },
    { name: 'relatedPages', label: 'Páginas relacionadas', type: 'relationship', relationTo: 'pages', hasMany: true,
      filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
    { name: 'slug', label: 'Slug (segmento de la ruta)', type: 'text', maxLength: 80 },
    { name: 'primaryCategory', label: 'Categoría principal', type: 'relationship', relationTo: 'categories', hasMany: false,
      filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
    // TER-46: identity of the linked global template; empty for a free page. The
    // server only accepts published templates (editorial/content.ts).
    { name: 'template', label: 'Plantilla global', type: 'relationship', relationTo: 'templates', hasMany: false }],
}

export function contentFields(type: ContentType): Field[] {
  const fields = [...commonFields(), ...typeFields[type](), ...sectionFields(type),
    ...taxonomyTypes.map(target => relation(target, target))]
  for (const target of contentTypes.filter(target => target !== type)) fields.push(relation(target, target))
  fields.push(list('highlights', [contentReference('target'), text('caption')]))
  return fields
}

/** Values the retired `defaultProfile` column accepted (enum of migration
 * 20261207_010000_profiles). Frozen: the column only keeps historical evidence. */
const retiredDefaultProfiles = ['generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing'] as const

/** A field kept only so that historical versions keep their stored value and
 * their approved digest (editorial/fingerprint.ts): it is not part of any form,
 * projection or contract, the editorial command refuses input for it and every
 * new version stores NULL (editorial/workflow.ts). The column is never dropped
 * nor rewritten. */
export const isRetiredField = (field: Field) => field.custom?.illapaRetired === true

/** ADR-007 §2.3: a category classifies and orders pages and owns the route
 * prefix; it may name its landing page and carries its own SEO. It never
 * defines the structure of page data nor suggests a profile: the profile is
 * chosen on each page (corrección funcional 07-12-2026, TER-38). */
export const categoryConfigurationFields = (): Field[] => [
  // Retired «Perfil sugerido para páginas nuevas»: historical evidence only.
  { name: 'defaultProfile', label: 'Perfil sugerido (retirado)', type: 'select', options: [...retiredDefaultProfiles],
    admin: { hidden: true, readOnly: true, disableListColumn: true, disableListFilter: true },
    custom: { illapaRetired: true, illapaRetiredReason: 'El perfil sugerido para páginas nuevas se retiró de las categorías: el perfil de datos se elige en cada página.' } },
  { name: 'landingPage', label: 'Página de aterrizaje', type: 'relationship', relationTo: 'pages', hasMany: false,
    admin: { description: 'Página con perfil «Página de categoría» cuya categoría principal es esta categoría.' },
    filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
  { name: 'seoTitle', label: 'Título SEO', type: 'text', maxLength: 200 },
  { name: 'seoDescription', label: 'Descripción SEO', type: 'textarea', maxLength: 500 },
]

export function editorialFields(type: EditorialType): Field[] {
  if (type === 'categories' || type === 'tags') return [
    text('title', true), text('slug'), { name: 'description', type: 'textarea' },
    { name: 'sortOrder', type: 'number', min: 0, max: 1000000 },
    { name: 'indexIntent', type: 'select', options: ['noindex', 'index'] },
    relation('parent', type, false),
    { name: 'image', type: 'relationship', relationTo: 'media', custom: { illapaMediaKind: 'image', illapaApprovedMedia: true } },
    ...(type === 'categories' ? categoryConfigurationFields() : []),
  ]
  return contentFields(type)
}
