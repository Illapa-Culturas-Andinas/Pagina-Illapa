'use client'
import { useForm, useTranslation } from '@payloadcms/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../nav/Icon'
import { browserApi } from '../shared/browserApi'
import { messagesFor } from '../shared/messages'
import { explain, result } from './failure'
import { canSuggest, lengthFor, pageContext } from './fields'

type Input = HTMLInputElement | HTMLTextAreaElement
type Mode = 'complete' | 'write' | 'improve'
/** `text` es lo que se propone; `base`, lo que había en el campo al pedirlo: si cambió, ya no vale. */
type Proposal = { mode: Mode; base: string; text: string }
type State = { busy?: boolean; error?: string; proposal?: Proposal }

const pauseMs = 1200
const minimum = 12
const locales = ['es', 'en', 'pt'] as const
type Locale = (typeof locales)[number]

/** Texto de un campo con la propuesta aceptada. */
const accepted = ({ mode, base, text }: Proposal) => (mode === 'complete' ? base + text : text)

/**
 * Propuestas del asistente en los campos de texto de la página. Es un solo componente que sigue al
 * campo enfocado, en vez de uno por campo: una página tiene cientos. Nada se escribe hasta que la
 * persona acepta la propuesta.
 */
export function Suggestions({
  apiUrl,
  autocomplete,
  pageId,
}: {
  apiUrl: string
  autocomplete: boolean
  pageId: number | null
}) {
  const { dispatchFields, getData, setModified, getFields } = useForm()
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const api = useMemo(() => browserApi(apiUrl, 'assistant'), [apiUrl])
  const [input, setInput] = useState<Input | null>(null)
  const [state, setState] = useState<State>({})
  const turn = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const markets = useRef(new Map<number, Locale>())

  const reset = useCallback(() => {
    turn.current++
    clearTimeout(timer.current)
    setState({})
  }, [])

  /** El idioma en que se escribe es el del sitio de la página, no el del panel. */
  const language = useCallback(
    async (site: unknown): Promise<Locale> => {
      const id = Number(site && typeof site === 'object' ? (site as { id: unknown }).id : site)
      const panel = locales.find(locale => locale === i18n.language) ?? 'es'
      if (!id) return panel
      const known = markets.current.get(id)
      if (known) return known
      const response = await fetch(`/api/sites/${id}?depth=0&select[locale]=true`, { credentials: 'include' })
      if (!response.ok) return panel
      const { locale } = (await response.json()) as { locale?: Locale }
      if (!locale || !locales.includes(locale)) return panel
      markets.current.set(id, locale)
      return locale
    },
    [i18n.language],
  )

  const ask = useCallback(
    async (field: Input, mode: Mode) => {
      const mine = ++turn.current
      clearTimeout(timer.current)
      const base = field.value
      setState({ busy: true })
      try {
        const data = getData() as Record<string, unknown>
        const label = field.closest('.field-type')?.querySelector('label')?.textContent?.replace(/\*$/, '').trim()
        const reply = await result(
          api.POST('/v1/assistant/suggestions', {
            body: {
              mode,
              label: (label || field.name).slice(0, 200),
              language: await language(data.site),
              text: base,
              context: pageContext(data, field.name),
              ...(lengthFor(field.name) ? { maxLength: lengthFor(field.name) } : {}),
              ...(pageId ? { pageId } : {}),
            },
          }),
        )
        if (turn.current !== mine || field.value !== base) return
        if (reply.text) setState({ proposal: { mode, base, text: reply.text } })
        else setState(mode === 'complete' ? {} : { error: text.suggestEmpty })
      } catch (failure) {
        if (turn.current === mine) setState({ error: explain(failure, text) })
      }
    },
    [api, getData, language, pageId, text],
  )

  const accept = useCallback(
    (field: Input, proposal: Proposal) => {
      if (field.value === proposal.base) {
        dispatchFields({ type: 'UPDATE', path: field.name, value: accepted(proposal) })
        setModified(true)
      }
      reset()
      field.focus()
    },
    [dispatchFields, reset, setModified],
  )

  // Sigue al campo enfocado de este formulario; solo textos en prosa que se puedan editar.
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof HTMLElement) || target.closest('.cms-suggest')) return
      const field =
        (target instanceof HTMLInputElement && target.type === 'text') || target instanceof HTMLTextAreaElement
          ? target
          : null
      const ok = field && !field.disabled && canSuggest(field.name) && field.name in getFields()
      const next = ok && field.closest('.collection-edit') ? field : null
      setInput(before => {
        if (before !== next) reset()
        return next
      })
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [getFields, reset])

  useEffect(() => {
    if (!input) return
    const onInput = () => {
      reset()
      const atEnd = input.selectionEnd === input.value.length
      if (autocomplete && atEnd && input.value.trim().length >= minimum)
        timer.current = setTimeout(() => {
          if (document.activeElement === input) void ask(input, 'complete')
        }, pauseMs)
    }
    input.addEventListener('input', onInput)
    return () => {
      input.removeEventListener('input', onInput)
      clearTimeout(timer.current)
    }
  }, [ask, autocomplete, input, reset])

  const { busy, error, proposal } = state
  useEffect(() => {
    if (!input || !(proposal || busy)) return
    const onKey = (event: Event) => {
      const { key, shiftKey } = event as KeyboardEvent
      if (key === 'Tab' && !shiftKey && proposal) {
        event.preventDefault()
        accept(input, proposal)
      } else if (key === 'Escape') {
        event.preventDefault()
        reset()
      }
    }
    input.addEventListener('keydown', onKey)
    return () => input.removeEventListener('keydown', onKey)
  }, [accept, busy, input, proposal, reset])

  const host = input?.closest('.field-type')
  if (!input || !host) return null
  const mode = input.value.trim() ? 'improve' : 'write'
  return createPortal(
    // Pulsar aquí no quita el foco del campo.
    <div className="cms-suggest" onMouseDown={event => event.preventDefault()}>
      {!proposal && (
        // Sin `disabled`: pulsarlo entonces quitaría el foco al campo y Tab y Esc dejarían de valer.
        <button type="button" aria-disabled={busy} onClick={() => !busy && void ask(input, mode)}>
          <Icon name="assistant" />
          {busy ? text.suggestThinking : mode === 'write' ? text.suggestWrite : text.suggestImprove}
        </button>
      )}
      <div className="cms-suggest__box" role="status">
        {proposal && (
          <>
            <p>
              {proposal.mode === 'complete' && <span>…{proposal.base.slice(-40)}</span>}
              {proposal.text}
            </p>
            <div className="cms-suggest__actions">
              <button type="button" onClick={() => accept(input, proposal)}>
                {text.suggestAccept}
              </button>
              <button type="button" onClick={reset}>
                {text.suggestDismiss}
              </button>
              <small>{text.suggestHint}</small>
            </div>
          </>
        )}
        {error && <p className="cms-assistant__error">{error}</p>}
      </div>
    </div>,
    host,
  )
}
