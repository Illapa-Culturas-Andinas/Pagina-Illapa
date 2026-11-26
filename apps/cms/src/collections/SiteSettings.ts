import type { Field } from 'payload'
import { contentTypes } from './content/fields'
import { navigationItems, navigationSubItems } from '../../../../packages/contracts/public-catalog-v1.ts'

const navigationLink = (): Field[] => [
  { name: 'label', type: 'text', required: true },
  { name: 'target', type: 'relationship', relationTo: [...contentTypes], required: true },
]
// One nesting level keeps menus bounded and renderable.
const navigation = (name: string): Field => ({
  name, type: 'array', maxRows: navigationItems, fields: [...navigationLink(),
    // Short table name: the generated one exceeds PostgreSQL's identifier limit.
    { name: 'subItems', label: 'Submenú', type: 'array', maxRows: navigationSubItems, dbName: name === 'mainNavigation' ? 'settings_main_sub' : 'settings_footer_sub', fields: navigationLink() }],
})

export const settingsFields = (): Field[] => [
  { name: 'title', label: 'Nombre de marca', type: 'text', required: true },
  { name: 'tagline', type: 'text' },
  { name: 'logo', label: 'Logotipo', type: 'relationship', relationTo: 'media', custom: { illapaMediaKind: 'image' },
    filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
  { name: 'contactName', type: 'text' },
  { name: 'contactEmail', type: 'text' },
  { name: 'contactPhone', type: 'text' },
  navigation('mainNavigation'), navigation('footerNavigation'),
  { name: 'seoTitle', type: 'text' },
  { name: 'seoDescription', type: 'textarea' },
  { name: 'indexIntent', type: 'select', options: ['unspecified', 'noindex'] },
]
