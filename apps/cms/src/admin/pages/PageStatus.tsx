type Text = { statusPublished: string; statusDraft: string; statusReview: string }

/** Estado de una página, con palabra y color: publicada, borrador o lista para revisar. */
export function PageStatus({ status, review, text }: { status?: string | null; review?: boolean | null; text: Text }) {
  const state = status === 'published' ? 'published' : review ? 'review' : 'draft'
  const label = { published: text.statusPublished, review: text.statusReview, draft: text.statusDraft }[state]
  return <span className={`cms-status cms-status--${state}`}>{label}</span>
}
