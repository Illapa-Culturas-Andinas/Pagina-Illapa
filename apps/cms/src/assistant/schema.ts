import type { Block, Field } from 'payload'
import type { Label } from '../shared/i18n.ts'

/**
 * Descripción de los campos de las páginas para el asistente de contenidos (servicio aparte).
 * Con ella sabe qué textos existen aunque estén vacíos, qué listas admiten filas nuevas y con
 * qué campos, y qué componentes hay en el catálogo. Se deriva de la configuración de Payload,
 * así que nunca se desalinea del CMS.
 *
 * Las filas y pestañas sin nombre son solo maquetación: sus campos se aplanan en el padre.
 */
export type SchemaField =
  | { name: string; type: 'text' | 'textarea'; label?: Label; required?: boolean; maxLength?: number }
  | { name: string; type: 'richText'; label?: Label; required?: boolean }
  | { name: string; type: 'array'; label?: Label; minRows?: number; maxRows?: number; fields: SchemaField[] }
  | { name: string; type: 'group'; label?: Label; fields: SchemaField[] }
  | { name: string; type: 'blocks'; label?: Label; blocks: string[] }
  | { name: string; type: 'other'; required?: boolean }

export type AssistantSchema = {
  page: SchemaField[]
  components: Record<string, { label?: Label; fields: SchemaField[] }>
}

const labelOf = (field: { label?: unknown }): Label | undefined =>
  field.label && typeof field.label === 'object' && 'es' in field.label ? (field.label as Label) : undefined

const flags = (field: { required?: boolean }) => (field.required ? { required: true } : {})

export function describeFields(fields: readonly Field[]): SchemaField[] {
  return fields.flatMap((field): SchemaField[] => {
    if (field.type === 'ui') return []
    if (field.type === 'row' || field.type === 'collapsible') return describeFields(field.fields)
    if (field.type === 'tabs')
      return field.tabs.flatMap(tab =>
        'name' in tab && tab.name
          ? [{ name: tab.name, type: 'group' as const, label: labelOf(tab), fields: describeFields(tab.fields) }]
          : describeFields(tab.fields),
      )
    if (!('name' in field) || !field.name) return []
    const { name } = field
    const label = labelOf(field)
    switch (field.type) {
      case 'text':
      case 'textarea':
        if ('hasMany' in field && field.hasMany) return [{ name, type: 'other', ...flags(field) }]
        return [
          {
            name,
            type: field.type,
            label,
            ...flags(field),
            ...(typeof field.maxLength === 'number' ? { maxLength: field.maxLength } : {}),
          },
        ]
      case 'richText':
        return [{ name, type: 'richText', label, ...flags(field) }]
      case 'array':
        return [
          {
            name,
            type: 'array',
            label,
            ...(typeof field.minRows === 'number' ? { minRows: field.minRows } : {}),
            ...(typeof field.maxRows === 'number' ? { maxRows: field.maxRows } : {}),
            fields: describeFields(field.fields),
          },
        ]
      case 'group':
        return [{ name, type: 'group', label, fields: describeFields(field.fields) }]
      case 'blocks':
        return [
          {
            name,
            type: 'blocks',
            label,
            blocks: (field.blocks as Block[]).map(block => block.slug),
          },
        ]
      default:
        return [{ name, type: 'other', ...flags(field as { required?: boolean }) }]
    }
  })
}

export function describePages(pageFields: readonly Field[], blocks: readonly Block[]): AssistantSchema {
  return {
    page: describeFields(pageFields),
    components: Object.fromEntries(
      blocks.map(block => [
        block.slug,
        { label: labelOf({ label: block.labels?.singular }), fields: describeFields(block.fields) },
      ]),
    ),
  }
}
