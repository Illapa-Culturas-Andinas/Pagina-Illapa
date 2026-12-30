'use client'
import { useAuth, useTranslation } from '@payloadcms/ui'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon } from '../nav/Icon'
import { messagesFor } from '../shared/messages'
import { Chat } from './Chat'

export type OpenPage = { id: number; title: string; modified: boolean }
type Assistant = {
  apiUrl: string | null
  open: boolean
  setOpen: (open: boolean) => void
  /** Página abierta en el formulario; la anuncia `PageAssistant`. */
  setPage: (page: OpenPage | null) => void
  /** Proponer cómo sigue el texto mientras se escribe. */
  autocomplete: boolean
  setAutocomplete: (on: boolean) => void
}
const Context = createContext<Assistant | null>(null)
export const useAssistant = () => useContext(Context)

const openKey = 'cms-assistant-open'
const autocompleteKey = 'cms-assistant-autocomplete'
const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: boolean) => {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // Sin almacenamiento, la preferencia dura lo que la visita.
  }
}

/**
 * El asistente vive en una barra a la derecha, fuera de cada vista: sigue abierto, con su
 * conversación, al pasar de una página a otra.
 */
export function Dock({ apiUrl, children }: { apiUrl: string | null; children?: ReactNode }) {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const [open, setOpenState] = useState(false)
  const [autocomplete, setAutocompleteState] = useState(true)
  const [page, setPage] = useState<OpenPage | null>(null)

  useEffect(() => {
    // Preferencias del navegador: no se conocen al dibujar en el servidor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpenState(read(openKey) === '1')
    setAutocompleteState(read(autocompleteKey) !== '0')
  }, [])

  const visible = open && Boolean(user && apiUrl)
  useEffect(() => {
    document.documentElement.toggleAttribute('data-cms-assistant', visible)
    return () => document.documentElement.removeAttribute('data-cms-assistant')
  }, [visible])

  const value = useMemo<Assistant>(
    () => ({
      apiUrl,
      open,
      setOpen: next => {
        setOpenState(next)
        write(openKey, next)
      },
      setPage,
      autocomplete,
      setAutocomplete: next => {
        setAutocompleteState(next)
        write(autocompleteKey, next)
      },
    }),
    [apiUrl, open, autocomplete],
  )

  return (
    <Context.Provider value={value}>
      {children}
      {visible && apiUrl && (
        <aside className="cms-assistant" aria-label={text.assistant}>
          <header className="cms-assistant__bar">
            <Icon name="assistant" />
            <h2>{text.assistant}</h2>
            <button type="button" onClick={() => value.setOpen(false)} aria-label={text.assistantClose}>
              ×
            </button>
          </header>
          <Chat apiUrl={apiUrl} page={page} text={text} />
          <label className="cms-assistant__option">
            <input
              type="checkbox"
              checked={autocomplete}
              onChange={event => value.setAutocomplete(event.target.checked)}
            />
            {text.assistantAutocomplete}
          </label>
        </aside>
      )}
    </Context.Provider>
  )
}

/** Botón de la cabecera que abre y cierra el asistente. */
export function AssistantToggle() {
  const assistant = useAssistant()
  const { user } = useAuth()
  const { i18n } = useTranslation()
  if (!assistant?.apiUrl || !user) return null
  return (
    <button
      type="button"
      className="cms-assistant-toggle"
      aria-expanded={assistant.open}
      onClick={() => assistant.setOpen(!assistant.open)}
    >
      <Icon name="assistant" />
      <span>{messagesFor(i18n.language).assistant}</span>
    </button>
  )
}
