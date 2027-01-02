'use client'
import { useDocumentInfo, useForm, useFormFields, useTranslation } from '@payloadcms/ui'
import type { SeoProposal } from '@platform/contracts/client'
import { useMemo, useState } from 'react'
import { idOf } from '../../shared/access'
import type { AdminLanguage } from '../../shared/i18n'
import { usePhotos } from '../media/ImageFit'
import { useAssistant } from '../assistant/Dock'
import { explain, result } from '../assistant/failure'
import { useMarketLanguage } from '../assistant/market'
import { Icon } from '../nav/Icon'
import { browserApi } from '../shared/browserApi'
import { messagesFor } from '../shared/messages'
import { PageLinks } from './PageLinks'
import { currentOf, notesWith, Proposal, type Accepted, type Current } from './Proposal'
import { questionsPlace, searchLengths, seoRequest, type ReviewedPage } from './review'
import { faqHeading, seoTexts } from './texts'

type Ready = { proposal: SeoProposal; current: Current; language: AdminLanguage; canAsk: boolean }
type State = { busy?: boolean; error?: string; used?: boolean; ready?: Ready }
type Data = Record<string, unknown> & ReviewedPage

const cell = (value: string) => ({ value, initialValue: value, valid: true, passesCondition: true })
const shorten = (value: string, max: number) => (value.length > max ? `${value.slice(0, max).trimEnd()}…` : value)

const useText = (path: string) => String(useFormFields(([fields]) => fields[path]?.value) ?? '').trim()

/** `true` si la plantilla fija los bloques de la página: entonces no se le puede añadir uno. */
async function hasFixedBlocks(template: unknown): Promise<boolean> {
  const id = idOf(template)
  if (!id) return false
  const response = await fetch(`/api/templates/${id}?depth=0&select[slots]=true`, { credentials: 'include' })
  // Sin saberlo, no se ofrece añadir un bloque que la plantilla quitaría al guardar.
  return !response.ok || Boolean(((await response.json()) as { slots?: unknown[] }).slots?.length)
}

/** En la ficha de una página: cómo se vería en Google y, con un clic, la propuesta de la IA para todo su SEO. */
export function SeoHelper() {
  const { i18n } = useTranslation()
  const text = seoTexts(i18n.language)
  const { id } = useDocumentInfo()
  const { addFieldRow, dispatchFields, getData, setModified } = useForm()
  const apiUrl = useAssistant()?.apiUrl
  const api = useMemo(() => (apiUrl ? browserApi(apiUrl, 'assistant') : null), [apiUrl])
  const market = useMarketLanguage()
  const [state, setState] = useState<State>({})
  const pageTitle = useText('title')
  const excerpt = useText('excerpt')
  const title = useText('seo.title') || pageTitle
  const description = useText('seo.description') || excerpt
  const path = useText('path')
  const photo = usePhotos(useFormFields(([fields]) => fields.image?.value))[0]
  const picture = photo?.sourceUrl || photo?.sizes?.card?.url || photo?.url

  async function ask() {
    if (!api) return
    setState({ busy: true })
    try {
      const data = getData() as Data
      const [language, fixed] = await Promise.all([market(data.site), hasFixedBlocks(data.template)])
      const body = seoRequest(data, {
        language,
        panelLanguage: i18n.language as AdminLanguage,
        pageId: id ? Number(id) : null,
      })
      if (!body) return setState({ error: text.helperEmpty })
      const proposal = await result(api.POST('/v1/assistant/seo', { body }))
      const canAsk = !(fixed && questionsPlace(data.components ?? []).isNew)
      setState({ ready: { proposal, current: currentOf(data), language, canAsk } })
    } catch (failure) {
      setState({ error: explain(failure, messagesFor(i18n.language)) })
    }
  }

  function use({ faq, notes, excerpt, ...seo }: Accepted, language: AdminLanguage) {
    const data = getData() as Data
    const write = (field: string, next: string) => dispatchFields({ type: 'UPDATE', path: field, value: next })
    for (const [name, next] of Object.entries(seo)) write(`seo.${name}`, next)
    if (excerpt) write('excerpt', excerpt)
    if (notes.length) write('teamNotes', notesWith(data.teamNotes as string | null, notes))
    if (faq.length) {
      const { index, isNew } = questionsPlace(data.components ?? [])
      const own = isNew ? [] : data.components?.[index]?.items
      const first = Array.isArray(own) ? own.length : 0
      if (isNew)
        addFieldRow({
          blockType: 'faq',
          path: 'components',
          schemaPath: 'components',
          rowIndex: index,
          subFieldState: { heading: cell(faqHeading[language]) },
        })
      const items = `components.${index}.items`
      for (const [offset, { question, answer }] of faq.entries())
        addFieldRow({
          rowIndex: first + offset,
          path: items,
          schemaPath: items,
          subFieldState: { question: cell(question), answer: cell(answer) },
        })
    }
    setModified(true)
    setState({ used: true })
  }

  const { ready } = state
  return (
    <>
      <section className="cms-seo">
        <h4>{text.preview}</h4>
        <div className="cms-seo__google">
          <small>{path.split('/').filter(Boolean).join(' › ')}</small>
          <strong>{shorten(title, searchLengths.title) || text.previewNoTitle}</strong>
          <p>{shorten(description, searchLengths.description) || text.previewNoDescription}</p>
        </div>
        <h4>{text.shared}</h4>
        <div className="cms-seo__shared">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura del panel, ya reducida */}
          {picture ? <img src={picture} alt="" /> : <small>{text.sharedNoImage}</small>}
          <strong>{title || text.previewNoTitle}</strong>
          <p>{shorten(description, searchLengths.description)}</p>
        </div>
        {api && (
          <>
            <p>{text.helperLead}</p>
            <button
              type="button"
              className="btn btn--style-secondary btn--size-medium cms-seo__ask"
              disabled={state.busy}
              onClick={() => void ask()}
            >
              <Icon name="assistant" />
              {ready || state.used ? text.again : text.helper}
            </button>
            <p role="status">{state.busy ? text.thinking : state.used ? text.used : null}</p>
            {state.error && (
              <p role="alert" className="cms-assistant__error">
                {state.error}
              </p>
            )}
            {ready && (
              <Proposal proposal={ready.proposal} current={ready.current} canAsk={ready.canAsk} text={text}>
                {accepted => (
                  <>
                    <button
                      type="button"
                      className="btn btn--style-primary btn--size-small"
                      onClick={() => use(accepted, ready.language)}
                    >
                      {text.use}
                    </button>
                    <button
                      type="button"
                      className="btn btn--style-secondary btn--size-small"
                      onClick={() => setState({})}
                    >
                      {text.dismiss}
                    </button>
                  </>
                )}
              </Proposal>
            )}
          </>
        )}
      </section>
      <PageLinks text={text} />
    </>
  )
}
