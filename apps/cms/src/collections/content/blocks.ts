import type { Block, Field } from 'payload'
import type { PageBlockV1 } from '../../../../../packages/contracts/page-blocks-v1'
import { galleryItems } from '../../../../../packages/contracts/public-content-v1.ts'
import { contentReference, rich, text, type ContentType } from './fieldGroups.ts'

export const proseBlock = () => ({ slug: 'prose', labels: { singular: 'Texto', plural: 'Textos' }, fields: [text('heading', true), rich('body')] })
export const selectionBlock = () => ({ slug: 'selection', labels: { singular: 'Selección editorial', plural: 'Selecciones editoriales' }, fields: [text('heading', true),
  contentReference('items', true)] })

const blockImage = (): Field => ({ name: 'image', type: 'relationship', relationTo: 'media', required: true,
  custom: { illapaMediaKind: 'image' }, filterOptions: ({ data }) => ({ site: { equals: data?.site } }) })
const supportingText = (): Field => ({ name: 'text', label: 'Texto de apoyo', type: 'textarea' })

/** Reusable private image block; reference policy is enforced in the shared workflow. */
export const governedImageBlock = (): Block => ({ slug: 'governed-image',
  labels: { singular: 'Imagen gobernada', plural: 'Imágenes gobernadas' },
  fields: [text('heading', true), blockImage()] })

export const heroBlock = (): Block => ({ slug: 'hero', labels: { singular: 'Portada', plural: 'Portadas' },
  fields: [text('heading', true), supportingText(), blockImage()] })

/** Internal destinations only: prices, availability and external checkout are not modelled. */
export const ctaBlock = (): Block => ({ slug: 'cta', labels: { singular: 'Llamada a la acción', plural: 'Llamadas a la acción' },
  fields: [text('heading', true), supportingText(),
    { name: 'label', label: 'Texto del enlace', type: 'text', required: true }, contentReference('target')] })

export const galleryBlock = (): Block => ({ slug: 'gallery', labels: { singular: 'Galería', plural: 'Galerías' },
  fields: [text('heading', true), { name: 'items', label: 'Imágenes', type: 'array', required: true, maxRows: galleryItems,
    fields: [blockImage(), { name: 'caption', label: 'Pie de foto', type: 'text' }] }] })

const catalog = { prose: proseBlock, selection: selectionBlock, 'governed-image': governedImageBlock, hero: heroBlock,
  cta: ctaBlock, gallery: galleryBlock } satisfies Record<PageBlockV1['blockType'], () => Block>

export const permittedBlocks = {
  pages: ['prose', 'selection', 'governed-image', 'hero', 'cta', 'gallery'],
  articles: [],
  destinations: [],
  experiences: [],
  tours: [],
} as const satisfies Record<ContentType, readonly (keyof typeof catalog)[]>

export function sectionFields(type: ContentType): Field[] {
  const blocks = permittedBlocks[type].map(slug => catalog[slug]())
  return blocks.length ? [{ name: 'sections', type: 'blocks', blocks }] : []
}
