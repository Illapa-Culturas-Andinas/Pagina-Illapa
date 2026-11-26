import { validateLexical } from './lexical.ts'
import { galleryItems } from '../../../../packages/contracts/public-content-v1.ts'
import type {
  PagePreviewBlock,
  PagePreviewDiagnostic,
  PagePreviewImage,
  PagePreviewLink,
  PagePreviewRichNode,
} from './pagePreviewContract.ts'

type Row = Record<string, unknown>
export type PreviewReference = { collection: string; id: string }
export type PreviewMedia = ({ status: 'available'; url: string } | { status: 'withdrawn' | 'unavailable'; url: null }) & {
  title: string
  alt: string
}
export type PagePreviewResolvers = {
  link: (reference: PreviewReference) => Promise<PagePreviewLink | null>
  media: (id: string | null) => Promise<PreviewMedia | null>
}

const record = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string' ? value : ''
const id = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
  ? String(value) : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null
const labels = { prose: 'Texto', selection: 'Selección editorial', 'governed-image': 'Imagen gobernada', hero: 'Portada', cta: 'Llamada a la acción', gallery: 'Galería' }

function reference(value: unknown): PreviewReference | null {
  if (!record(value) || typeof value.relationTo !== 'string') return null
  const target = id(value.value)
  return target ? { collection: value.relationTo, id: target } : null
}

function diagnostic(code: PagePreviewDiagnostic['code'], message: string): PagePreviewDiagnostic {
  return { code, message }
}

function unique(diagnostics: PagePreviewDiagnostic[]) {
  return diagnostics.filter((item, at) => diagnostics.findIndex(candidate => candidate.code === item.code && candidate.message === item.message) === at)
}

async function rich(value: unknown, resolvers: PagePreviewResolvers, diagnostics: PagePreviewDiagnostic[]): Promise<PagePreviewRichNode[]> {
  if (value == null) {
    diagnostics.push(diagnostic('invalid-content', 'El contenido enriquecido todavía no está configurado.'))
    return []
  }
  try { validateLexical(value) } catch {
    diagnostics.push(diagnostic('invalid-content', 'El contenido enriquecido guardado no cumple la gramática segura y no se muestra.'))
    return []
  }
  async function node(value: unknown): Promise<PagePreviewRichNode> {
    const current = value as Row
    const children = async () => inOrder(current.children as unknown[], node)
    switch (current.type) {
      case 'text':
        return { type: 'text', text: text(current.text), bold: (Number(current.format) & 1) !== 0,
          italic: (Number(current.format) & 2) !== 0 }
      case 'linebreak': return { type: 'linebreak' }
      case 'link': {
        const fields = current.fields as Row
        const targetReference = reference(fields.doc)
        const target = targetReference ? await resolvers.link(targetReference) : null
        if (!target) diagnostics.push(diagnostic('link-unavailable', 'Hay un enlace interno que no está disponible en este sitio; su texto se conserva.'))
        else if (!target.pathname) diagnostics.push(diagnostic('link-unpublished', `El destino "${target.title}" no tiene ruta publicada; el enlace se muestra como texto.`))
        return { type: 'link', target, children: await children() }
      }
      case 'paragraph': return { type: 'paragraph', children: await children() }
      case 'heading': return { type: 'heading', tag: current.tag as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', children: await children() }
      case 'quote': return { type: 'quote', children: await children() }
      case 'list': return { type: 'list', tag: current.tag as 'ol' | 'ul', children: await children() }
      case 'listitem': return { type: 'listitem', children: await children() }
      default: throw new Error('Validated Lexical node missing from preview projection')
    }
  }
  const root = (value as Row).root as Row
  return inOrder(root.children as unknown[], node)
}

/** Saved content this preview cannot represent, as opposed to an infrastructure failure. */
export class UnsupportedPreviewContent extends Error {}

/** One lookup at a time: a large page must not queue thousands of statements on
 * the shared pool that also serves editors and the public API.
 */
async function inOrder<T, R>(rows: readonly T[], project: (row: T, index: number) => Promise<R>): Promise<R[]> {
  const result: R[] = []
  for (const [index, row] of rows.entries()) result.push(await project(row, index))
  return result
}

export async function projectPageSections(value: unknown, resolvers: PagePreviewResolvers): Promise<PagePreviewBlock[]> {
  if (!Array.isArray(value) || value.length > 100) throw new UnsupportedPreviewContent('Invalid saved page sections')
  return inOrder(value, async (input, index): Promise<PagePreviewBlock> => {
    if (!record(input) || typeof input.blockType !== 'string' || !Object.hasOwn(labels, input.blockType)) {
      throw new UnsupportedPreviewContent('Unknown saved page block')
    }
    const type = input.blockType as keyof typeof labels
    const diagnostics: PagePreviewDiagnostic[] = []
    const heading = text(input.heading)
    if (!heading.trim()) diagnostics.push(diagnostic('invalid-content', 'Falta el encabezado obligatorio del bloque.'))
    const base = { index, heading: heading || labels[type], diagnostics }
    const link = async (raw: unknown) => {
      const ref = reference(raw)
      const target = ref ? await resolvers.link(ref) : null
      if (!target) diagnostics.push(diagnostic('link-unavailable', 'El contenido relacionado no está disponible en este sitio.'))
      else if (!target.pathname) diagnostics.push(diagnostic('link-unpublished', `El destino "${target.title}" todavía no tiene una ruta publicada.`))
      return target
    }
    const image = async (raw: unknown, position = ''): Promise<PagePreviewImage | null> => {
      const media = await resolvers.media(id(raw))
      if (!media) {
        diagnostics.push(diagnostic('media-unavailable', `${position}El medio no está disponible en este sitio o ya no tiene una revisión entregable.`))
        return null
      }
      if (media.status === 'withdrawn') {
        diagnostics.push(diagnostic('media-withdrawn', `${position}El medio "${media.title}" fue retirado y no se muestra.`))
        return null
      }
      if (media.status === 'unavailable') {
        diagnostics.push(diagnostic('media-unavailable', `${position}El medio "${media.title}" no tiene una revisión de imagen entregable por la preview privada.`))
        return null
      }
      if (media.status === 'available') return { title: media.title, alt: media.alt, url: media.url }
      return null
    }
    switch (type) {
      case 'prose':
        return { ...base, type, body: await rich(input.body, resolvers, diagnostics), diagnostics: unique(diagnostics) }
      case 'selection': {
        if (!Array.isArray(input.items)) diagnostics.push(diagnostic('invalid-content', 'La selección todavía no tiene una lista de contenidos.'))
        const rows = Array.isArray(input.items) ? input.items : []
        return { ...base, type, items: await inOrder(rows, async item => ({ target: await link(item) })), diagnostics: unique(diagnostics) }
      }
      case 'governed-image':
        return { ...base, type, image: await image(input.image), diagnostics: unique(diagnostics) }
      case 'hero':
        return { ...base, type, text: text(input.text), image: await image(input.image), diagnostics: unique(diagnostics) }
      case 'cta':
        return { ...base, type, text: text(input.text), label: text(input.label), target: await link(input.target), diagnostics: unique(diagnostics) }
      case 'gallery': {
        if (!Array.isArray(input.items)) diagnostics.push(diagnostic('invalid-content', 'La galería todavía no tiene una lista de imágenes.'))
        const rows = Array.isArray(input.items) ? input.items.filter(record) : []
        if (rows.length > galleryItems) throw new UnsupportedPreviewContent('Gallery exceeds its image limit')
        return { ...base, type, items: await inOrder(rows, async (item, at) => ({
          image: await image(item.image, `Imagen ${at + 1}: `), caption: text(item.caption),
        })), diagnostics: unique(diagnostics) }
      }
    }
  })
}
