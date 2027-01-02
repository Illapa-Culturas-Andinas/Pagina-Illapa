'use client'
import { useTranslation } from '@payloadcms/ui'
import type { SeoProposal } from '@platform/contracts/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { AdminLanguage } from '../../shared/i18n'
import type { Page } from '../../payload-types'
import { explain, result } from '../assistant/failure'
import { browserApi } from '../shared/browserApi'
import { messagesFor } from '../shared/messages'
import { currentOf, notesWith, Proposal, type Accepted } from './Proposal'
import { questionsPlace, seoRequest, withQuestions } from './review'
import { faqHeading, seoTexts } from './texts'

export type ImproveRow = {
  id: number
  title: string
  path: string
  /** Nombre del sitio, si se ven varios a la vez. */
  site: string
  language: AdminLanguage
  /** Lo que le falta, ya redactado. */
  missing: string[]
  /** Publicada y sin cambios a medias. */
  clean: boolean
  /** Su plantilla fija los bloques. */
  fixedBlocks: boolean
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

export function ImproveList({ rows, apiUrl }: { rows: ImproveRow[]; apiUrl: string | null }) {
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
                  <li key={item}>{item}</li>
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
