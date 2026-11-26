import type { Field } from 'payload'

export const contentTypes = ['tours', 'destinations', 'experiences', 'articles', 'pages'] as const
export type ContentType = typeof contentTypes[number]
export const text = (name: string, required = false): Field => ({ name, type: 'text', required })
export const rich = (name: string): Field => ({ name, type: 'richText', required: true })
export const list = (name: string, fields: Field[]): Field => ({ name, type: 'array', fields, maxRows: 100 })
export const relation = (name: string, relationTo: ContentType | 'categories' | 'tags', hasMany = true): Field => ({ name, type: 'relationship', relationTo, hasMany,
  filterOptions: ({ data }) => ({ site: { equals: data?.site } }) })

export const contentReference = (name: string, hasMany = false): Field => ({
  name, type: 'relationship', relationTo: [...contentTypes], required: true,
  ...(hasMany ? { hasMany: true } : {}),
  filterOptions: ({ data }) => ({ site: { equals: data?.site } }),
})

export const routeFields = (): Field[] => [
  { name: 'pathname', label: 'Ruta propuesta', type: 'text', required: true },
  { name: 'routeChange', type: 'group', fields: [text('reason'),
    { name: 'decision', type: 'select', options: ['replace', 'redirect-proposal'] }, text('note')] },
]

export const seoField = (): Field => ({
  name: 'seo', type: 'group', fields: [text('title', true), { name: 'description', type: 'textarea', required: true },
    text('openGraphTitle'), text('openGraphDescription'),
    { name: 'indexIntent', type: 'select', required: true, defaultValue: 'noindex', options: ['noindex', 'index'] },
    text('primaryTopic'), text('searchIntent'), text('market'), { name: 'reviewAt', type: 'date' }],
})

export const commonFields = (): Field[] => [
  text('title', true), { name: 'summary', type: 'textarea', required: true }, rich('body'),
  ...routeFields(), seoField(),
  { name: 'mediaReferences', type: 'array', maxRows: 100, custom: { illapaMediaUsageField: 'usage' }, fields: [
    { name: 'asset', type: 'relationship', relationTo: 'media', required: true,
      filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
    text('assetReference'), text('rightsEvidence'), text('alt'),
    { name: 'usage', type: 'select', required: true, options: ['gallery', 'social', 'document', 'hero'] },
  ] },
  list('contextualLinks', [text('label', true), contentReference('target')]),
]
