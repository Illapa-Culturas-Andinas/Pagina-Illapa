'use client'
import { useTranslation } from '@payloadcms/ui'
import type { SeoProposal } from '@platform/contracts/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useMemo, useState } from 'react'
import type { AdminLanguage } from '../../shared/i18n'
import type { Page } from '../../payload-types'
import { explain, result } from '../assistant/failure'
import { browserApi } from '../shared/browserApi'
import { messagesFor } from '../shared/messages'
import { currentOf, notesWith, Proposal, type Accepted } from './Proposal'
import { questionsPlace, seoRequest, withQuestions, type Issue } from './review'
import { faqHeading, seoTexts, type SeoTexts } from './texts'

export type ImproveRow = {
  id: number
  title: string
  path: string
  /** Nombre del sitio, si se ven varios a la vez. */
  site: string
  language: AdminLanguage
  missing: Issue[]
  titleLength: number
  descriptionLength: number
  /** Publicada y sin cambios a medias. */
  clean: boolean
  /** Su plantilla fija los bloques. */
  fixedBlocks: boolean
  byline: NonNullable<Page['byline']>
}
type State = {
  step?: 'waiting' | 'thinking' | 'saving'
  error?: string
  done?: string
  ready?: { proposal: SeoProposal; page: Page }
}

/** Cuántas propuestas se piden de una vez: cada una se paga y hay que leerla. */
const batch = 10

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'include', ...init })
  const body = (await response.json().catch(() => null)) as
    (T & { errors?: { message?: string; data?: { errors?: { message?: string }[] } }[] }) | null
  if (response.ok && body) return body
  const error = body?.errors?.[0]
  throw new Error(error?.data?.errors?.[0]?.message ?? error?.message ?? '')
}

const save = (id: number, publish: boolean, changes: object) =>
  api(`/pages/${id}?depth=0${publish ? '' : '&draft=true'}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...changes, _status: publish ? 'published' : 'draft' }),
  })

const read = (id: number) => api<Page>(`/pages/${id}?depth=0&draft=true`)

export function ImproveList({
  rows,
  apiUrl,
  authors,
}: {
  rows: ImproveRow[]
  apiUrl: string | null
  authors: string[]
}) {
  const { i18n } = useTranslation()
  const text = seoTexts(i18n.language)
  const router = useRouter()
  const assistant = useMemo(() => (apiUrl ? browserApi(apiUrl, 'assistant') : null), [apiUrl])
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set())
  const [states, setStates] = useState<Record<number, State>>({})
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState('')
  const set = (id: number, state: State) => setStates(all => ({ ...all, [id]: state }))
  const reason = (failure: unknown) => (failure instanceof Error && failure.message) || text.failed
  const chosen = rows.filter(row => marked.has(row.id))

  async function propose(targets: ImproveRow[]) {
    if (!assistant) return
    setBusy(true)
    setSummary('')
    for (const { id } of targets) set(id, { step: 'waiting' })
    for (const row of targets) {
      set(row.id, { step: 'thinking' })
      try {
        const page = await read(row.id)
        const body = seoRequest(page as unknown as Record<string, unknown>, {
          language: row.language,
          panelLanguage: i18n.language as AdminLanguage,
          pageId: row.id,
        })
        const proposal = body && (await result(assistant.POST('/v1/assistant/seo', { body })))
        set(row.id, proposal ? { ready: { proposal, page } } : { error: text.helperEmpty })
      } catch (failure) {
        set(row.id, { error: explain(failure, messagesFor(i18n.language)) })
      }
    }
    setBusy(false)
  }

  async function keep(row: ImproveRow, { faq, notes, excerpt, ...seo }: Accepted, publish: boolean) {
    const before = states[row.id]
    set(row.id, { ...before, error: undefined, step: 'saving' })
    try {
      // Se lee otra vez: alguien pudo cambiar la página mientras se revisaba la propuesta.
      const page = await read(row.id)
      const components = faq.length
        ? withQuestions(page.components ?? [], faq, { heading: faqHeading[row.language], fixed: row.fixedBlocks })
        : null
      const now = publish && page._status === 'published'
      await save(row.id, now, {
        seo: { ...page.seo, ...seo },
        ...(excerpt ? { excerpt } : {}),
        ...(components ? { components } : {}),
        ...(notes.length ? { teamNotes: notesWith(page.teamNotes, notes) } : {}),
      })
      set(row.id, { done: now ? text.savedPublished : text.savedDraft })
      // Ya completa, la página sale de la lista: el aviso queda arriba.
      setSummary(`«${row.title}»: ${now ? text.savedPublished : text.savedDraft}`)
      router.refresh()
    } catch (failure) {
      set(row.id, { ...before, step: undefined, error: reason(failure) })
    }
  }

  async function sign(byline: { author: string; role?: string; reviewedAt?: string }, publish: boolean) {
    setBusy(true)
    let count = 0
    for (const row of chosen) {
      set(row.id, { ...states[row.id], error: undefined, step: 'saving' })
      try {
        const now = publish && row.clean
        await save(row.id, now, { byline: { ...row.byline, ...byline } })
        set(row.id, { ...states[row.id], step: undefined, done: now ? text.savedPublished : text.savedDraft })
        count++
      } catch (failure) {
        set(row.id, { ...states[row.id], step: undefined, error: reason(failure) })
      }
    }
    setBusy(false)
    setMarked(new Set())
    setSummary(text.saved(count))
    router.refresh()
  }

  if (!rows.length) return <p role="status">{summary || text.none}</p>
  const allMarked = rows.every(row => marked.has(row.id))
  return (
    <>
      <div className="cms-improve__bar">
        <label>
          <input
            type="checkbox"
            checked={allMarked}
            onChange={() => setMarked(new Set(allMarked ? [] : rows.map(row => row.id)))}
          />
          <span>{text.selectAll}</span>
        </label>
        {chosen.length > 0 && <strong>{text.selected(chosen.length)}</strong>}
        {assistant && (
          <button
            type="button"
            className="btn btn--style-secondary btn--size-small"
            disabled={busy || !chosen.length}
            onClick={() => void propose(chosen.slice(0, batch))}
          >
            {text.propose(batch)}
          </button>
        )}
        <span role="status">{summary}</span>
      </div>
      {chosen.length > 0 && <Sign authors={authors} busy={busy} text={text} onSign={sign} />}
      <ul className="cms-inquiries__list">
        {rows.map(row => {
          const state = states[row.id] ?? {}
          const { ready, step } = state
          return (
            <li key={row.id}>
              <header>
                <input
                  type="checkbox"
                  aria-label={text.select(row.title)}
                  checked={marked.has(row.id)}
                  onChange={({ target }) =>
                    setMarked(before => {
                      const next = new Set(before)
                      if (target.checked) next.add(row.id)
                      else next.delete(row.id)
                      return next
                    })
                  }
                />
                <Link href={`/admin/collections/pages/${row.id}`} prefetch={false}>
                  {row.title}
                </Link>
                <span>{[row.site, row.path].filter(Boolean).join(' · ')}</span>
              </header>
              <ul className="cms-improve__missing">
                {row.missing.map(item => (
                  <li key={item}>{text.details[item](item === 'title' ? row.titleLength : row.descriptionLength)}</li>
                ))}
                {!row.clean && <li data-note>{text.pending}</li>}
              </ul>
              {assistant && !ready && !step && (
                <button
                  type="button"
                  className="btn btn--style-secondary btn--size-small"
                  disabled={busy}
                  onClick={() => void propose([row])}
                >
                  {text.proposeOne}
                </button>
              )}
              <p role="status">
                {step === 'waiting'
                  ? text.waiting
                  : step === 'thinking'
                    ? text.thinking
                    : step === 'saving'
                      ? text.saving
                      : state.done}
              </p>
              {state.error && (
                <p role="alert" className="cms-assistant__error">
                  {state.error}
                </p>
              )}
              {ready && (
                <Proposal
                  proposal={ready.proposal}
                  current={currentOf(ready.page)}
                  canAsk={!(row.fixedBlocks && questionsPlace(ready.page.components ?? []).isNew)}
                  text={text}
                >
                  {accepted => (
                    <>
                      {(row.clean ? [false, true] : [false]).map(publish => (
                        <button
                          key={String(publish)}
                          type="button"
                          className={`btn btn--style-${publish || !row.clean ? 'primary' : 'secondary'} btn--size-small`}
                          disabled={step === 'saving'}
                          onClick={() => void keep(row, accepted, publish)}
                        >
                          {publish ? text.savePublish : text.saveDraft}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn btn--style-secondary btn--size-small"
                        onClick={() => set(row.id, {})}
                      >
                        {text.dismiss}
                      </button>
                    </>
                  )}
                </Proposal>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Quién firma las páginas marcadas. Lo escribe una persona: la IA no pone nombres. */
function Sign({
  authors,
  busy,
  text,
  onSign,
}: {
  authors: string[]
  busy: boolean
  text: SeoTexts
  onSign: (byline: { author: string; role?: string; reviewedAt?: string }, publish: boolean) => Promise<void>
}) {
  const id = useId()
  return (
    <form
      className="cms-improve__sign"
      onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const author = String(form.get('author')).trim()
        const role = String(form.get('role')).trim()
        if (!author) return
        void onSign(
          {
            author,
            ...(role ? { role } : {}),
            ...(form.get('reviewed') ? { reviewedAt: new Date().toISOString() } : {}),
          },
          Boolean(form.get('publish')),
        )
      }}
    >
      <p>{text.signLead}</p>
      <label>
        {text.signName}
        <input name="author" type="text" required maxLength={120} list={`${id}-authors`} autoComplete="off" />
      </label>
      <datalist id={`${id}-authors`}>
        {authors.map(name => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label>
        {text.signRole}
        <input name="role" type="text" maxLength={120} autoComplete="off" />
      </label>
      <label data-check>
        <input name="reviewed" type="checkbox" />
        {text.signReviewed}
      </label>
      <label data-check>
        <input name="publish" type="checkbox" />
        {text.publishToo}
      </label>
      <button type="submit" className="btn btn--style-primary btn--size-small" disabled={busy}>
        {text.sign}
      </button>
    </form>
  )
}
