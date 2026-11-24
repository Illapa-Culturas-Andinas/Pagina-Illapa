import type { Field } from 'payload'

export const contentTypes = ['tours', 'destinations', 'experiences', 'articles', 'pages'] as const
export type ContentType = typeof contentTypes[number]
export const taxonomyTypes = ['categories', 'tags'] as const
export const editorialTypes = [...contentTypes, ...taxonomyTypes] as const
export type EditorialType = typeof editorialTypes[number]
const text = (name: string, required = false): Field => ({ name, type: 'text', required })
const rich = (name: string): Field => ({ name, type: 'richText', required: true })
const list = (name: string, fields: Field[]): Field => ({ name, type: 'array', fields, maxRows: 100 })
const relation = (name: string, relationTo: EditorialType, hasMany = true): Field => ({ name, type: 'relationship', relationTo, hasMany,
  filterOptions: ({ data }) => ({ site: { equals: data?.site } }) })

const common = (): Field[] => [
  text('title', true), { name: 'summary', type: 'textarea', required: true }, rich('body'),
  { name: 'pathname', label: 'Ruta propuesta', type: 'text', required: true },
  { name: 'routeChange', type: 'group', fields: [text('reason'),
    { name: 'decision', type: 'select', options: ['replace', 'redirect-proposal'] }, text('note')] },
  { name: 'seo', type: 'group', fields: [text('title', true), { name: 'description', type: 'textarea', required: true },
    text('openGraphTitle'), text('openGraphDescription'),
    { name: 'indexIntent', type: 'select', required: true, defaultValue: 'noindex', options: ['noindex', 'index'] },
    text('primaryTopic'), text('searchIntent'), text('market'), { name: 'reviewAt', type: 'date' }] },
  // Media governance is owned by TER-11. Only documented, site-scoped external
  // asset references are accepted here; these do not grant access to Media.
  list('mediaReferences', [text('assetReference', true), text('rightsEvidence', true), text('alt', true),
    { name: 'usage', type: 'select', required: true, options: ['gallery', 'social'] }]),
  list('contextualLinks', [text('label', true), { name: 'target', type: 'relationship', relationTo: [...contentTypes], required: true }]),
]

export const proseBlock = () => ({ slug: 'prose', fields: [text('heading', true), rich('body')] })
export const selectionBlock = () => ({ slug: 'selection', fields: [text('heading', true),
  { name: 'items', type: 'relationship' as const, relationTo: [...contentTypes], hasMany: true, required: true }] })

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
  pages: () => [{ name: 'pageKind', type: 'select', required: true, options: ['home', 'institutional', 'commercial-hub', 'library'] },
    { name: 'sections', type: 'blocks', blocks: [proseBlock(), selectionBlock()] }],
}

export function contentFields(type: ContentType): Field[] {
  const fields = [...common(), ...typeFields[type](), ...taxonomyTypes.map(target => relation(target, target))]
  for (const target of contentTypes.filter(target => target !== type)) fields.push(relation(target, target))
  fields.push(list('highlights', [{ name: 'target', type: 'relationship', relationTo: [...contentTypes], required: true }, text('caption')]))
  return fields
}

export function editorialFields(type: EditorialType): Field[] {
  if (type === 'categories' || type === 'tags') return [text('title', true), { name: 'description', type: 'textarea' }, relation('parent', type, false)]
  return contentFields(type)
}
