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
  const search = [
    ['titleLength', title > 0 && title <= 60],
    ['descriptionLength', description >= 70 && description <= 160],
    ['faq', answered],
    ['author', Boolean(value('byline.author'))],
    ['reviewed', Boolean(value('byline.reviewedAt'))],
  ] as const
  return { main, search, hidden: Boolean(value('seo.noindex')) }
}
