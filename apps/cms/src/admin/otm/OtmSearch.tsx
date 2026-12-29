'use client'
import { useForm, useTranslation } from '@payloadcms/ui'
import type { OtmItinerary } from '@platform/contracts/client'
import { useId, useState } from 'react'
import { adminLanguages, type AdminLanguage } from '../../shared/i18n'
import { browserApi } from '../shared/browserApi'
import { messagesFor, type Messages } from '../shared/messages'

const languageNames: Record<AdminLanguage, string> = { es: 'Español', en: 'English', pt: 'Português' }
const cell = (value: string) => ({ value, initialValue: value, valid: true, passesCondition: true })

type Search = { language: AdminLanguage; search?: string }
type Found = { asked: Search; items: OtmItinerary[]; total: number; next: string | null }

const problem = (code: string | undefined, text: Messages) =>
  code === 'otm_off' ? text.otmOff : code === 'otm_denied' ? text.otmDenied : text.otmFailed

/**
 * Busca itinerarios del OTM y añade el elegido como un día más. Nunca toca los días que ya hay, y
 * lo añadido queda en el borrador: la web no cambia hasta que se publica.
 */
export function OtmSearch({
  apiUrl,
  daysPath,
  siteLanguage,
}: {
  apiUrl: string
  daysPath: string
  siteLanguage: AdminLanguage
}) {
  const { addFieldRow } = useForm()
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const id = useId()
  const [name, setName] = useState('')
  const [language, setLanguage] = useState(siteLanguage)
  const [found, setFound] = useState<Found | null>(null)
  const [added, setAdded] = useState<string[]>([])
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})

  async function search(more?: Found) {
    const asked = more?.asked ?? { language, search: name.trim() || undefined }
    setState({ busy: true })
    try {
      const { data, error } = await browserApi(apiUrl).GET('/v1/otm/itineraries', {
        params: { query: { ...asked, after: more?.next ?? undefined, limit: 20 } },
      })
      if (!data) return setState({ error: problem(error?.code, text) })
      setFound({ asked, items: [...(more?.items ?? []), ...data.items], total: data.total, next: data.next })
      setState({})
    } catch {
      setState({ error: text.otmFailed })
    }
  }

  function add(item: OtmItinerary) {
    addFieldRow({
      path: daysPath,
      schemaPath: daysPath,
      subFieldState: {
        title: cell(item.title),
        summary: cell(item.summary),
        description: cell(item.description),
      },
    })
    setAdded(ids => [...ids, item.id])
  }

  return (
    <details className="cms-otm">
      <summary>{text.otmTitle}</summary>
      <p>{text.otmHelp}</p>
      <div className="cms-otm__row">
        <input
          type="search"
          maxLength={100}
          aria-label={text.otmName}
          placeholder={text.otmName}
          value={name}
          onChange={event => setName(event.target.value)}
          onKeyDown={event => {
            // Está dentro del formulario de la página: Intro busca, no guarda.
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (!state.busy) void search()
          }}
        />
        <label htmlFor={`${id}-language`}>{text.otmLanguage}</label>
        <select
          id={`${id}-language`}
          value={language}
          onChange={event => setLanguage(event.target.value as AdminLanguage)}
        >
          {adminLanguages.map(value => (
            <option key={value} value={value}>
              {languageNames[value]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          disabled={state.busy}
          onClick={() => void search()}
        >
          {text.otmSearch}
        </button>
      </div>
      <p role="status">
        {state.error ?? (state.busy ? text.otmSearching : found && `${found.items.length} / ${found.total}`)}
      </p>
      {found && (
        <ul>
          {found.items.map(item => (
            <li key={item.id}>
              <details>
                <summary>{item.title}</summary>
                {item.summary && <p>{item.summary}</p>}
                <p className="cms-otm__text">{item.description || text.otmNoText}</p>
                <NotCopied title={text.otmIncluded} items={item.included} />
                <NotCopied title={text.otmExcluded} items={item.excluded} />
              </details>
              <button type="button" className="btn btn--style-secondary btn--size-small" onClick={() => add(item)}>
                {added.includes(item.id) ? text.otmAddAgain : text.otmAdd}
              </button>
            </li>
          ))}
        </ul>
      )}
      {found?.next && (
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          disabled={state.busy}
          onClick={() => void search(found)}
        >
          {text.otmMore}
        </button>
      )}
    </details>
  )
}

function NotCopied({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <>
      <strong>{title}</strong>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </>
  )
}
