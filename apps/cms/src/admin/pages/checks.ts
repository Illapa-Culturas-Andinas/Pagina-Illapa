import { covers, searchLengths } from '../seo/review.ts'

type Form = Record<string, { value?: unknown; rows?: { blockType?: string }[] } | undefined>

/** Qué tiene ya una página de lo principal y de lo que leen los buscadores y los asistentes de IA. */
export function pageChecks(form: Form) {
  const value = (path: string) => form[path]?.value
  const length = (path: string) => String(value(path) ?? '').trim().length
  const main = [
    ['title', Boolean(value('title'))],
    ['excerpt', Boolean(value('excerpt'))],
    ['image', Boolean(value('image'))],
    ['description', Boolean(value('seo.description'))],
  ] as const
  const title = length('seo.title') || length('title')
  // Sin descripción propia, a los buscadores se les da el resumen.
  const description = length('seo.description') || length('excerpt')
  const answered = (form.components?.rows ?? []).some(
    ({ blockType }, index) =>
      blockType === 'faq' &&
      !value(`components.${index}.hidden`) &&
      (form[`components.${index}.items`]?.rows?.length ?? 0) > 0,
  )
  const keyword = value('seo.keyword')
  const search = [
    ['keyword', Boolean(keyword)],
    [
      'keywordUsed',
      covers(value('seo.title') || value('title'), keyword) &&
        covers(value('seo.description') || value('excerpt'), keyword),
    ],
    ['titleLength', title > 0 && title <= searchLengths.title],
    ['descriptionLength', description >= searchLengths.descriptionMin && description <= searchLengths.description],
    ['faq', answered],
    ['author', Boolean(value('byline.author'))],
    ['reviewed', Boolean(value('byline.reviewedAt'))],
  ] as const
  return { main, search, hidden: Boolean(value('seo.noindex')) }
}
