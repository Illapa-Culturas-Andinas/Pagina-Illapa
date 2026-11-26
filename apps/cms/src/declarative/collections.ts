import type { CollectionConfig } from 'payload'
import { isAdministrator } from '../access/administrator'
import { createEntries, definitionSlug, entrySlug, guard, readDefinitions, readEntries, updateEntries } from './guard'
import { attributeTypes, limits } from './schema'

/** Type catalogue. Each row is one immutable version of one site's type. */
export const DeclarativeDefinitions: CollectionConfig = {
  slug: definitionSlug,
  labels: { singular: 'Tipo declarativo', plural: 'Tipos declarativos' },
  admin: {
    useAsTitle: 'label', defaultColumns: ['label', 'key', 'version', 'site'],
    description: 'Cada registro es una versión inmutable. Para cambiar un tipo, cree otra con la misma clave y la versión siguiente.',
  },
  access: { read: readDefinitions, create: isAdministrator, update: () => false, delete: () => false },
  disableDuplicate: true,
  graphQL: false,
  hooks: { beforeOperation: [guard('definition')] },
  indexes: [{ fields: ['site', 'key', 'version'], unique: true }],
  fields: [
    { name: 'site', type: 'relationship', relationTo: 'sites', required: true, index: true },
    { name: 'key', type: 'text', required: true, admin: { description: 'Identificador estable: minúsculas, números y guiones.' } },
    { name: 'version', type: 'number', required: true, admin: { description: '1 para un tipo nuevo; después, la última versión más uno.' } },
    { name: 'label', type: 'text', required: true },
    { name: 'attributes', type: 'array', required: true, labels: { singular: 'Campo', plural: 'Campos' }, maxRows: limits.attributes, fields: [
      { name: 'key', type: 'text', required: true },
      { name: 'label', type: 'text', required: true },
      { name: 'type', type: 'select', required: true, options: [...attributeTypes] },
      { name: 'required', type: 'checkbox', defaultValue: false },
      { name: 'maxLength', type: 'number', admin: { condition: (_, row) => row?.type === 'text' || row?.type === 'textarea' } },
      { name: 'min', type: 'number', admin: { condition: (_, row) => row?.type === 'integer' } },
      { name: 'max', type: 'number', admin: { condition: (_, row) => row?.type === 'integer' } },
      { name: 'options', type: 'textarea', admin: { condition: (_, row) => row?.type === 'select', description: 'Una opción por línea.' } },
    ] },
  ],
}

/** Private values of a declarative type. There is no publication or public read. */
export const DeclarativeEntries: CollectionConfig = {
  slug: entrySlug,
  labels: { singular: 'Registro declarativo', plural: 'Registros declarativos' },
  admin: {
    defaultColumns: ['id', 'definition', 'revision', 'updatedAt'],
    description: 'Registros privados. El sitio se obtiene del tipo y no existe publicación.',
  },
  access: { read: readEntries, create: createEntries, update: updateEntries, delete: () => false },
  disableDuplicate: true,
  graphQL: false,
  hooks: { beforeOperation: [guard('entry')] },
  fields: [
    // Server-assigned from the definition; not `required` so the panel can omit it.
    { name: 'site', type: 'relationship', relationTo: 'sites', index: true, admin: { readOnly: true } },
    { name: 'definition', type: 'relationship', relationTo: definitionSlug, required: true, index: true },
    { name: 'revision', type: 'number', admin: { readOnly: true } },
    { name: 'values', type: 'json', required: true, admin: { description: 'Objeto con las claves del tipo. Omita los campos opcionales sin valor.' } },
  ],
}
