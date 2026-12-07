import type { Block, Field } from 'payload'
import type { PageBlockV1 } from '../../../../../packages/contracts/page-blocks-v1'
import { componentLimits } from '../../../../../packages/contracts/components-v1.ts'
import { galleryItems } from '../../../../../packages/contracts/public-content-v1.ts'
import { contentReference, rich, text, type ContentType } from './fieldGroups.ts'

/** ADR-007 §2.6: one global definition per component, shared by every site.
 * Instances live inside each page (and therefore inside one site). */

export const proseBlock = () => ({ slug: 'prose', labels: { singular: 'Texto con encabezado (v1)', plural: 'Textos con encabezado (v1)' }, fields: [text('heading', true), rich('body')] })
export const selectionBlock = () => ({ slug: 'selection', labels: { singular: 'Contenido relacionado', plural: 'Contenidos relacionados' }, fields: [text('heading', true),
  contentReference('items', true)] })

const blockImage = (required = true): Field => ({ name: 'image', type: 'relationship', relationTo: 'media', required,
  custom: { illapaMediaKind: 'image' }, filterOptions: ({ data }) => ({ site: { equals: data?.site } }) })
const supportingText = (): Field => ({ name: 'text', label: 'Texto de apoyo', type: 'textarea' })
const labelled = (name: string, label: string, required = false, maxLength: number = componentLimits.shortText): Field => ({ name, label, type: 'text', required, maxLength })
const area = (name: string, label: string, required = false): Field => ({ name, label, type: 'textarea', required, maxLength: componentLimits.longText })

/** Reusable private image block; reference policy is enforced in the shared workflow. */
export const governedImageBlock = (): Block => ({ slug: 'governed-image',
  labels: { singular: 'Imagen', plural: 'Imágenes' },
  fields: [text('heading', true),
    { name: 'source', label: 'Origen de la imagen', type: 'select', enumName: 'enum_component_image_source', options: [{ value: 'media', label: 'Biblioteca del sitio' }, { value: 'external', label: 'URL externa autorizada' }] },
    blockImage(false),
    labelled('externalUrl', 'URL https de la imagen', false, 2000),
    labelled('alt', 'Texto alternativo de la imagen externa', false, 500),
    labelled('license', 'Licencia de la imagen externa', false, 500),
    labelled('credit', 'Crédito de la imagen externa', false, 500),
  ] })

export const heroBlock = (): Block => ({ slug: 'hero', labels: { singular: 'Portada', plural: 'Portadas' },
  fields: [text('heading', true), supportingText(), blockImage()] })

/** Internal destinations only: prices, availability and external checkout are not modelled. */
export const ctaBlock = (): Block => ({ slug: 'cta', labels: { singular: 'Llamada a la acción', plural: 'Llamadas a la acción' },
  fields: [text('heading', true), supportingText(),
    { name: 'label', label: 'Texto del enlace', type: 'text', required: true }, contentReference('target')] })

export const galleryBlock = (): Block => ({ slug: 'gallery', labels: { singular: 'Galería', plural: 'Galerías' },
  fields: [text('heading', true), { name: 'items', label: 'Imágenes', type: 'array', required: true, maxRows: galleryItems,
    fields: [blockImage(), { name: 'caption', label: 'Pie de foto', type: 'text' }] }] })

export const headingBlock = (): Block => ({ slug: 'heading', labels: { singular: 'Encabezado', plural: 'Encabezados' },
  fields: [{ name: 'level', label: 'Nivel', type: 'select', required: true, defaultValue: '2',
    options: ['2', '3', '4', '5', '6'].map(value => ({ label: 'H' + value, value })) }, labelled('text', 'Texto', true, 500)] })

export const richTextBlock = (): Block => ({ slug: 'rich-text', labels: { singular: 'Texto enriquecido', plural: 'Textos enriquecidos' },
  fields: [{ ...rich('body'), label: 'Contenido' } as Field] })

export const faqBlock = (): Block => ({ slug: 'faq', labels: { singular: 'Preguntas frecuentes', plural: 'Preguntas frecuentes' },
  fields: [{ name: 'items', label: 'Preguntas', type: 'array', required: true, maxRows: componentLimits.faqItems,
    fields: [labelled('question', 'Pregunta', true, 500), area('answer', 'Respuesta', true)] }] })

export const videoBlock = (): Block => ({ slug: 'video', labels: { singular: 'Vídeo', plural: 'Vídeos' },
  fields: [{ name: 'url', label: 'Dirección del vídeo (YouTube o Vimeo)', type: 'text', required: true, maxLength: 2000 },
    labelled('title', 'Título accesible del vídeo', true, 500)] })

export const listBlock = (): Block => ({ slug: 'list', labels: { singular: 'Lista', plural: 'Listas' },
  fields: [{ name: 'style', label: 'Estilo', type: 'select', required: true, defaultValue: 'bullet',
    options: [{ label: 'Viñetas', value: 'bullet' }, { label: 'Numerada', value: 'number' }] },
  { name: 'items', label: 'Elementos', type: 'array', required: true, maxRows: componentLimits.listItems, fields: [labelled('text', 'Elemento', true, 1000)] }] })

export const linksBlock = (): Block => ({ slug: 'links', labels: { singular: 'Enlaces', plural: 'Bloques de enlaces' },
  fields: [{ name: 'items', label: 'Enlaces', type: 'array', required: true, maxRows: componentLimits.links, fields: [
    labelled('label', 'Texto del enlace', true),
    { name: 'kind', label: 'Tipo', type: 'select', required: true, defaultValue: 'internal',
      options: [{ label: 'Página de este sitio', value: 'internal' }, { label: 'Sitio externo (https)', value: 'external' }] },
    { name: 'page', label: 'Página de este sitio', type: 'relationship', relationTo: 'pages',
      filterOptions: ({ data }) => ({ site: { equals: data?.site } }) },
    { name: 'url', label: 'Dirección externa (https)', type: 'text', maxLength: 2000 }] }] })

export const itineraryBlock = (): Block => ({ slug: 'itinerary', labels: { singular: 'Itinerario', plural: 'Itinerarios' },
  fields: [{ name: 'stages', label: 'Etapas', type: 'array', required: true, maxRows: componentLimits.itineraryStages, fields: [
    { name: 'day', label: 'Día', type: 'number', required: true, min: 1, max: 365 }, labelled('title', 'Título', true, 500), area('description', 'Descripción', true)] }] })

export const tableBlock = (): Block => ({ slug: 'table', labels: { singular: 'Tabla', plural: 'Tablas' },
  fields: [labelled('caption', 'Título de la tabla', true, 500),
    { name: 'columns', label: 'Columnas', type: 'array', required: true, maxRows: componentLimits.tableColumns, fields: [labelled('label', 'Encabezado de columna', true, 500)] },
    { name: 'rows', label: 'Filas', type: 'array', required: true, maxRows: componentLimits.tableRows, fields: [
      { name: 'cells', label: 'Celdas (en el orden de las columnas)', type: 'array', required: true, maxRows: componentLimits.tableColumns,
        fields: [labelled('value', 'Valor', false, componentLimits.tableCellLength)] }] }] })

const catalog = { prose: proseBlock, selection: selectionBlock, 'governed-image': governedImageBlock, hero: heroBlock,
  cta: ctaBlock, gallery: galleryBlock, heading: headingBlock, 'rich-text': richTextBlock, faq: faqBlock, video: videoBlock,
  list: listBlock, links: linksBlock, itinerary: itineraryBlock, table: tableBlock,
} satisfies Record<PageBlockV1['blockType'] | ComponentBlockType, () => Block>

export type ComponentBlockType = 'heading' | 'rich-text' | 'faq' | 'video' | 'list' | 'links' | 'itinerary' | 'table'
/** Blocks representable only by the public page contract v2. */
export const v2OnlyBlocks: readonly string[] = ['heading', 'rich-text', 'faq', 'video', 'list', 'links', 'itinerary', 'table']

export const permittedBlocks = {
  pages: ['heading', 'rich-text', 'faq', 'governed-image', 'video', 'gallery', 'list', 'links', 'itinerary', 'table', 'cta', 'selection', 'hero', 'prose'],
  articles: [],
  destinations: [],
  experiences: [],
  tours: [],
} as const satisfies Record<ContentType, readonly (keyof typeof catalog)[]>

/** TER-46/47: every page component carries its stable instance identity, the
 * template slot it fills (if any), the anchor of a local component inside a
 * flexible template and its visibility on this page. The server owns their
 * meaning (editorial/composition); hidden data is kept, never published. */
export const instanceFields = (): Field[] => [
  { name: 'schemaVersion', label: 'Versión del esquema', type: 'number', min: 1, max: 1, admin: { readOnly: true } },
  { name: 'instanceId', label: 'Identificador de la instancia', type: 'text', maxLength: 36, admin: { readOnly: true } },
  { name: 'slot', label: 'Componente de la plantilla', type: 'text', maxLength: 36 },
  { name: 'placement', label: 'Posición del componente local', type: 'text', maxLength: 6 },
  { name: 'anchor', label: 'Componente de referencia', type: 'text', maxLength: 36 },
  { name: 'hidden', label: 'Oculto en esta página', type: 'checkbox', defaultValue: false },
]

export function sectionFields(type: ContentType): Field[] {
  const blocks = permittedBlocks[type].map(slug => catalog[slug]()).map(block => ({ ...block, fields: [...block.fields, ...instanceFields()] }))
  return blocks.length ? [{ name: 'sections', label: 'Contenido', type: 'blocks', maxRows: componentLimits.sectionsPerPage, blocks }] : []
}
