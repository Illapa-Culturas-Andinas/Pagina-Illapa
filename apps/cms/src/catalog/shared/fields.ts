import type { Field } from 'payload'
import { l, type Label } from '../../shared/i18n.ts'

/** Campos reutilizables por los componentes del catálogo: se declaran una vez y se combinan. */

export const text = (name: string, label: Label, extra: Partial<Field> = {}): Field =>
  ({ name, label, type: 'text', ...extra }) as Field

export const longText = (name: string, label: Label, extra: Partial<Field> = {}): Field =>
  ({ name, label, type: 'textarea', ...extra }) as Field

export const image = (name = 'image', label: Label = l('Imagen', 'Image', 'Imagem')): Field => ({
  name,
  label,
  type: 'upload',
  relationTo: 'media',
})

export const images = (name: string, label: Label, maxRows: number): Field => ({
  name,
  label,
  type: 'upload',
  relationTo: 'media',
  hasMany: true,
  maxRows,
})

/** Título de sección en dos líneas, como en la web: entradilla ligera y título destacado. */
export const title: Field = {
  type: 'row',
  fields: [
    text('kicker', l('Entradilla', 'Kicker', 'Chamada'), {
      admin: {
        width: '40%',
        description: l(
          'Línea ligera sobre el título (opcional).',
          'Light line above the heading (optional).',
          'Linha leve acima do título (opcional).',
        ),
      },
    }),
    text('heading', l('Título', 'Heading', 'Título'), { admin: { width: '60%' } }),
  ],
}

export const intro = longText('text', l('Introducción', 'Intro', 'Introdução'))

const linkDescription = l(
  'Ruta del sitio (/tours/) o dirección https://',
  'Site path (/tours/) or https:// address',
  'Caminho do site (/tours/) ou endereço https://',
)

/** Par texto + enlace, en una fila. */
export const linkFields = (required: boolean): Field[] => [
  {
    type: 'row',
    fields: [
      text('label', l('Texto', 'Label', 'Texto'), { required }),
      text('url', l('Enlace', 'Link', 'Link'), { required, admin: { description: linkDescription } }),
    ],
  },
]

export const button = (name: string, label: Label): Field => ({ name, label, type: 'group', fields: linkFields(false) })

/** Lista de filas. Se muestran abiertas: una fila recién añadida debe enseñar sus campos. */
export const rows = (name: string, label: Label, row: Label, fields: Field[], maxRows = 60): Field => ({
  name,
  label,
  type: 'array',
  maxRows,
  labels: { singular: row, plural: label },
  fields,
  admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
})

/** Lista de líneas de texto. */
export const lines = (name: string, label: Label): Field =>
  rows(name, label, l('Elemento', 'Item', 'Item'), [text('text', l('Texto', 'Text', 'Texto'), { required: true })])

export const currency = text('currency', l('Moneda', 'Currency', 'Moeda'), { defaultValue: 'USD', maxLength: 3 })
