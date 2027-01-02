import { pageTypes } from '../shared/pageTypes.ts'
import { pageContext } from '../assistant/fields.ts'
import { significant, words } from './words.ts'

/** Lo que se lee entero en Google. Lo usan los avisos de la ficha, la lista de mejoras y el contador. */
export const searchLengths = { title: 60, descriptionMin: 70, description: 160, excerpt: 300 } as const

/** `true` si el texto contiene todas las palabras de la búsqueda, sin mirar tildes, orden ni palabras cortas. */
export function covers(text: unknown, keyword: unknown): boolean {
  const wanted = significant(keyword)
  const has = new Set(words(text))
  return wanted.length > 0 && wanted.every(word => has.has(word))
}

export const pageKinds = ['tour', 'destination', 'blog', 'other'] as const
export type PageKind = (typeof pageKinds)[number]

/** Qué es una página, por su plantilla o, en lo traído de WordPress, por la primera parte de su dirección. */
export function kindOf(template: string | null | undefined, path: string | null | undefined): PageKind {
  const section = path?.split('/').find(Boolean) ?? ''
  return (
    (pageTypes.find(type => type.key === template) ?? pageTypes.find(type => type.sections.includes(section)))?.key ??
    'other'
  )
}

export type Block = { blockType?: string; hidden?: boolean | null; items?: unknown }
export type ReviewedPage = {
  title?: string | null
  excerpt?: string | null
  seo?: { keyword?: string | null; title?: string | null; description?: string | null; noindex?: boolean | null } | null
  components?: readonly Block[] | null
}

export const issues = ['title', 'description', 'repeated', 'rival', 'faq', 'links', 'broken'] as const
export type Issue = (typeof issues)[number]

const answers = (block: Block) => block.blockType === 'faq' && !block.hidden

/** Lo que se lee de una página en Google: lo escrito para buscadores o, si falta, su título y su resumen. */
export const searchTexts = ({ title, excerpt, seo }: ReviewedPage) => ({
  title: (seo?.title?.trim() || title?.trim()) ?? '',
  description: (seo?.description?.trim() || excerpt?.trim()) ?? '',
})

/** Lo que solo se sabe al mirar el resto del sitio. */
export type Around = { repeated: boolean; rival: boolean; links: number; broken: number }

/** Qué le falta a una página para Google y los asistentes de IA. De una oculta a Google solo cuentan los enlaces rotos. */
export function issuesOf(page: ReviewedPage, kind: PageKind, around: Around): Issue[] {
  const broken = around.broken > 0
  if (page.seo?.noindex) return broken ? ['broken'] : []
  const { title, description } = searchTexts(page)
  const answered = (page.components ?? []).some(
    block => answers(block) && Array.isArray(block.items) && block.items.length > 0,
  )
  const missing: Record<Issue, boolean> = {
    title: title.length === 0 || title.length > searchLengths.title,
    description: description.length < searchLengths.descriptionMin || description.length > searchLengths.description,
    repeated: around.repeated,
    rival: around.rival,
    faq: kind !== 'other' && !answered,
    // Un tour ya lleva sus tarjetas; lo que se lee para informarse tiene que llevar a algún sitio.
    links: (kind === 'blog' || kind === 'destination') && around.links === 0,
    broken,
  }
  return issues.filter(issue => missing[issue])
}

export type Question = { question: string; answer: string }

/** Lo que cierra una página: las preguntas nuevas van antes. */
const closing = new Set(['contact', 'page-cards', 'cta'])

/** Dónde van las preguntas de una página: en su bloque de preguntas o, si no tiene, en uno nuevo antes del cierre. */
export function questionsPlace(blocks: readonly Block[]): { index: number; isNew: boolean } {
  const index = blocks.findIndex(answers)
  if (index >= 0) return { index, isNew: false }
  let end = blocks.length
  while (end > 0 && closing.has(blocks[end - 1].blockType ?? '')) end--
  return { index: end, isNew: true }
}

/** Los bloques con las preguntas añadidas; `null` si la plantilla fija los bloques y no tiene uno de preguntas. */
export function withQuestions<T extends Block>(
  blocks: readonly T[],
  questions: readonly Question[],
  { heading, fixed }: { heading: string; fixed: boolean },
): (T | Block)[] | null {
  const { index, isNew } = questionsPlace(blocks)
  if (isNew && fixed) return null
  const block = isNew ? null : blocks[index]
  const own = Array.isArray(block?.items) ? block.items : []
  const faq = { ...(block ?? { blockType: 'faq', heading }), items: [...own, ...questions] }
  return [...blocks.slice(0, index), faq, ...blocks.slice(isNew ? index : index + 1)]
}

type Language = 'es' | 'en' | 'pt'
const maxFields = 80
/** Con esto cabe un artículo largo, y una página enorme no dispara el coste. */
const maxTotal = 40_000

/** Lo que se envía al asistente para que proponga el SEO de una página; `null` si aún no hay de qué escribir. */
export function seoRequest(
  data: Record<string, unknown>,
  { language, panelLanguage, pageId }: { language: Language; panelLanguage: Language; pageId: number | null },
) {
  let left = maxTotal
  const context = pageContext(data, null, { fields: maxFields, chars: 4000 }).flatMap(({ label, text }) => {
    const part = text.slice(0, left)
    left -= part.length
    return part ? [{ label, text: part }] : []
  })
  if (!context.length) return null
  const seo = (data.seo ?? {}) as { keyword?: unknown }
  return {
    language,
    panelLanguage,
    keyword: String(seo.keyword ?? '').slice(0, 120),
    notes: String(data.teamNotes ?? '').slice(0, 6000),
    faq: true,
    context,
    ...(pageId ? { pageId } : {}),
  }
}
