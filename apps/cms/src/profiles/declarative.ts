import { limits, selectOptions, type Attribute } from '../declarative/schema.ts'
import { declarativeProfileKey, type ProfileDefinition, type ScalarField } from './model.ts'

/** A declarative profile (ADR-004 + ADR-007 §2.4, TER-42): an immutable
 * declarative definition version of the site, used as the structure of page
 * data. Its attributes map one-to-one onto the closed profile descriptors, with
 * the limits the declarative contract already enforces (declarative/schema.ts). */
export type DeclarativeDefinitionRow = { id: number; key: string; version: number; label: string }

export function declarativeField(attribute: Attribute): ScalarField {
  const common = { key: attribute.key, label: attribute.label, required: attribute.required, public: attribute.isPublic }
  switch (attribute.type) {
    case 'text': return { ...common, kind: 'text', maxLength: attribute.maxLength ?? limits.textDefault, singleLine: true }
    case 'textarea': return { ...common, kind: 'textarea', maxLength: attribute.maxLength ?? limits.textareaDefault }
    case 'integer': return { ...common, kind: 'integer', min: attribute.min ?? -limits.integerBound, max: attribute.max ?? limits.integerBound }
    case 'boolean': return { ...common, kind: 'boolean' }
    case 'date': return { ...common, kind: 'date', timestamp: false }
    case 'select': return { ...common, kind: 'select', options: selectOptions(attribute.options ?? '').map(option => ({ value: option, label: option })) }
  }
}

export function declarativeProfile(row: DeclarativeDefinitionRow, attributes: readonly Attribute[]): ProfileDefinition {
  return {
    key: declarativeProfileKey(row.key), pageKind: 'declarative', label: `${row.label} (v${row.version})`,
    description: 'Perfil declarativo del sitio: campos de un catálogo cerrado y tipado, definidos desde el CMS.',
    version: row.version, route: 'slug', fields: attributes.map(declarativeField), definition: row.id,
  }
}
