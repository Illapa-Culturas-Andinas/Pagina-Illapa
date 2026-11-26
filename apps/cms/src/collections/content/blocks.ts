import type { Block, Field } from 'payload'
import type { PageBlockV1 } from '../../../../../packages/contracts/page-blocks-v1'
import { contentReference, rich, text, type ContentType } from './fieldGroups.ts'

export const proseBlock = () => ({ slug: 'prose', labels: { singular: 'Texto', plural: 'Textos' }, fields: [text('heading', true), rich('body')] })
export const selectionBlock = () => ({ slug: 'selection', labels: { singular: 'Selección editorial', plural: 'Selecciones editoriales' }, fields: [text('heading', true),
  contentReference('items', true)] })

/** Reusable private image block; reference policy is enforced in the shared workflow. */
export const governedImageBlock = (): Block => ({ slug: 'governed-image',
  labels: { singular: 'Imagen gobernada', plural: 'Imágenes gobernadas' },
  fields: [text('heading', true), { name: 'image', type: 'relationship', relationTo: 'media', required: true,
    custom: { illapaMediaKind: 'image' }, filterOptions: ({ data }) => ({ site: { equals: data?.site } }) }] })

const catalog = { prose: proseBlock, selection: selectionBlock, 'governed-image': governedImageBlock } satisfies Record<PageBlockV1['blockType'], () => Block>

export const permittedBlocks = {
  pages: ['prose', 'selection', 'governed-image'],
  articles: [],
  destinations: [],
  experiences: [],
  tours: [],
} as const satisfies Record<ContentType, readonly (keyof typeof catalog)[]>

export function sectionFields(type: ContentType): Field[] {
  const blocks = permittedBlocks[type].map(slug => catalog[slug]())
  return blocks.length ? [{ name: 'sections', type: 'blocks', blocks }] : []
}
