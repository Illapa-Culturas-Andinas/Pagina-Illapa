import type { Field } from 'payload'
import { contentTypes } from './content/fields'

const navigation = (name: string): Field => ({
  name, type: 'array', fields: [
    { name: 'label', type: 'text', required: true },
    { name: 'target', type: 'relationship', relationTo: [...contentTypes], required: true },
  ],
})

export const settingsFields = (): Field[] => [
  { name: 'title', label: 'Nombre de marca', type: 'text', required: true },
  { name: 'tagline', type: 'text' },
  { name: 'contactName', type: 'text' },
  { name: 'contactEmail', type: 'text' },
  { name: 'contactPhone', type: 'text' },
  navigation('mainNavigation'), navigation('footerNavigation'),
  { name: 'seoTitle', type: 'text' },
  { name: 'seoDescription', type: 'textarea' },
  { name: 'indexIntent', type: 'select', options: ['unspecified', 'noindex'] },
]
