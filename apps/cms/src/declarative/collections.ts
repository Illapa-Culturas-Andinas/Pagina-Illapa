import type { CollectionConfig } from 'payload'
import { globalAccess } from '../access/permissions'
import { declarativeCatalog } from './catalog'
import { createEntries, definitionSlug, entrySlug, guard, readDefinitions, readEntries, updateEntries } from './guard'
import { recordRevision, workflowCommandEndpoint, workflowStatusEndpoint } from './publication'
import { attributeTypes, limits } from './schema'

// Panel components only change how values are entered and labelled. Every write
// still goes through Payload REST and the guard below.
const panel = '/admin/declarative'
const siteCell = `${panel}/Cells#SiteCell`

/** Type catalogue. Each row is one immutable version of one site's type. */
export const DeclarativeDefinitions: CollectionConfig = {
  slug: definitionSlug,
  labels: { singular: 'Tipo declarativo', plural: 'Tipos declarativos' },
  admin: {
    useAsTitle: 'label', defaultColumns: ['label', 'key', 'version', 'site'],
    description: 'Cada registro es una versión inmutable. Para cambiar un tipo, cree otra con la misma clave y la versión siguiente.',
  },
  access: { read: readDefinitions, create: globalAccess('declarative.manage'), update: () => false, delete: () => false },
  disableDuplicate: true,
  graphQL: false,
  hooks: { beforeOperation: [guard('definition')] },
  endpoints: [{ path: '/catalog', method: 'get', handler: declarativeCatalog }],
  indexes: [{ fields: ['site', 'key', 'version'], unique: true }],
  fields: [
    { name: 'site', label: 'Sitio', type: 'relationship', relationTo: 'sites', required: true, index: true,
      admin: { components: { Field: `${panel}/DefinitionFields#DefinitionSiteField`, Cell: siteCell } } },
    { name: 'key', label: 'Clave estable', type: 'text', required: true, admin: { description: 'Identificador estable: minúsculas, números y guiones.' } },
    { name: 'version', label: 'Versión', type: 'number', required: true,
      admin: { components: { Field: `${panel}/DefinitionFields#DefinitionVersionField` } } },
    { name: 'label', label: 'Nombre visible', type: 'text', required: true },
    { name: 'attributes', label: 'Campos', type: 'array', required: true, labels: { singular: 'Campo', plural: 'Campos' }, maxRows: limits.attributes, fields: [
      { name: 'key', label: 'Clave del campo', type: 'text', required: true, admin: { description: 'camelCase; identifica el valor entre versiones.' } },
      { name: 'label', label: 'Etiqueta', type: 'text', required: true },
      { name: 'type', label: 'Tipo de campo', type: 'select', required: true, options: [...attributeTypes],
        admin: { components: { Field: `${panel}/DefinitionFields#AttributeTypeField` } } },
      { name: 'required', label: 'Obligatorio', type: 'checkbox', defaultValue: false },
      { name: 'maxLength', label: 'Longitud máxima', type: 'number', admin: { condition: (_, row) => row?.type === 'text' || row?.type === 'textarea',
        description: `Vacío: ${limits.textDefault} (una línea) o ${limits.textareaDefault} (texto largo). Máximos: ${limits.textMaximum} y ${limits.textareaMaximum}.` } },
      { name: 'min', label: 'Mínimo', type: 'number', admin: { condition: (_, row) => row?.type === 'integer' } },
      { name: 'max', label: 'Máximo', type: 'number', admin: { condition: (_, row) => row?.type === 'integer' } },
      { name: 'options', label: 'Opciones', type: 'textarea', admin: { condition: (_, row) => row?.type === 'select',
        description: `Una opción por línea; de 1 a ${limits.options}, sin líneas vacías.` } },
      { name: 'isPublic', label: 'Público', type: 'checkbox', defaultValue: false, admin: {
        description: 'Privado por defecto. Solo se lee públicamente si una decisión de exposición habilita esta versión y el registro está publicado.' } },
    ] },
    // Presentation only: no column, type or submitted property.
    { name: 'assistant', type: 'ui', admin: { disableListColumn: true, components: { Field: `${panel}/DefinitionAssistant#DefinitionAssistant` } } },
  ],
}

/** Values of a declarative type. Private until an exact revision is reviewed and
 * published through the TER-9/TER-44 workflow and its version is exposed. */
export const DeclarativeEntries: CollectionConfig = {
  slug: entrySlug,
  labels: { singular: 'Registro declarativo', plural: 'Registros declarativos' },
  admin: {
    defaultColumns: ['id', 'definition', 'site', 'revision', 'updatedAt'],
    description: 'Registros privados por defecto. El sitio se obtiene del tipo. Cada guardado crea una revisión en borrador; solo una revisión aprobada y publicada de una versión expuesta se lee públicamente.',
  },
  access: { read: readEntries, create: createEntries, update: updateEntries, delete: () => false },
  disableDuplicate: true,
  graphQL: false,
  hooks: { beforeOperation: [guard('entry')], afterChange: [recordRevision] },
  endpoints: [
    { path: '/workflow', method: 'get', handler: workflowStatusEndpoint },
    { path: '/workflow', method: 'post', handler: workflowCommandEndpoint },
  ],
  fields: [
    // Server-assigned from the definition; not `required` so the panel can omit it.
    { name: 'site', label: 'Sitio', type: 'relationship', relationTo: 'sites', index: true,
      admin: { readOnly: true, components: { Field: `${panel}/EntryFields#EntrySiteField`, Cell: siteCell } } },
    { name: 'definition', label: 'Tipo y versión', type: 'relationship', relationTo: definitionSlug, required: true, index: true,
      admin: { components: { Field: `${panel}/EntryFields#EntryDefinitionField`, Cell: `${panel}/Cells#DefinitionCell` } } },
    { name: 'revision', label: 'Revisión', type: 'number', admin: { readOnly: true,
      description: 'La asigna el servidor. Si al guardar se informa un conflicto, otra edición se guardó antes: copie sus cambios y recargue la página.' } },
    { name: 'values', label: 'Valores', type: 'json', required: true, admin: { components: { Field: `${panel}/EntryValuesField#EntryValuesField` } } },
    // Presentation only: workflow state and commands go through /workflow.
    { name: 'workflow', type: 'ui', admin: { disableListColumn: true, components: { Field: `${panel}/EntryWorkflow#EntryWorkflow` } } },
  ],
}
