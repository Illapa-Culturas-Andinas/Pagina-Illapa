import type { ClientField } from '../editorial/workspace.ts'
import type { ProfileDefinition, ProfileField, ScalarField } from './model.ts'

/** Panel description of a profile: the same descriptors the server validates,
 * expressed as the schema the editorial workspace already renders. Presentation
 * only; it grants nothing and the server re-validates every value. */
export type ClientProfile = {
  key: string
  pageKind: string
  definition: number | null
  label: string
  description: string
  route: ProfileDefinition['route']
  fields: ClientField[]
}

function scalarField(field: ScalarField): ClientField {
  const common = { name: field.key, label: field.label, required: field.required, ...(field.description ? { description: field.description } : {}) }
  switch (field.kind) {
    case 'text': case 'url': return { ...common, type: 'text' }
    case 'textarea': return { ...common, type: 'textarea' }
    case 'integer': return { ...common, type: 'number', step: 1, min: field.min, max: field.max }
    case 'boolean': return { ...common, type: 'checkbox' }
    case 'date': return { ...common, type: 'date' }
    case 'select': return { ...common, type: 'select', options: field.options.map(option => ({ ...option })) }
    case 'rich': return { ...common, type: 'richText' }
    case 'page': return { ...common, type: 'relationship', relationTo: 'pages', hasMany: false, pageProfile: 'destination' }
  }
}

export function clientProfileField(field: ProfileField): ClientField {
  if (field.kind === 'list' || field.kind === 'group') {
    return { name: field.key, label: field.label, required: field.required, type: field.kind === 'list' ? 'array' : 'group',
      ...(field.description ? { description: field.description } : {}), fields: field.fields.map(scalarField) }
  }
  return scalarField(field)
}

export function clientProfile(definition: ProfileDefinition): ClientProfile {
  return { key: definition.key, pageKind: definition.pageKind, definition: definition.definition, label: definition.label,
    description: definition.description, route: definition.route, fields: definition.fields.map(clientProfileField) }
}
