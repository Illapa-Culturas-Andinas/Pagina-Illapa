'use client'
import Link from 'next/link'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { browserApi } from '../shared/browserApi'
import type { messagesFor } from '../shared/messages'
import type { OpenPage } from './Dock'
import { explain, result } from './failure'

type Message = { role: 'user' | 'assistant'; text: string }
type Conversation = { id: string; createdAt: string; preview?: string | null }
type Thread = { id: string; messages: Message[]; saved?: boolean }

const pageLink = /^\[([^\]]+)\]\((\/admin\/collections\/pages\/\d+)\)$/

/**
 * Negritas (**texto**) y enlaces a páginas del panel dentro de una línea. Sin HTML: el texto del
 * modelo nunca se inyecta, y un enlace a cualquier otro sitio se queda en texto.
 */
function inline(line: string): ReactNode[] {
  return line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/admin\/collections\/pages\/\d+\))/g).map((part, index) => {
    const link = pageLink.exec(part)
    if (link)
      return (
        <Link key={index} href={link[2]}>
          {link[1]}
        </Link>
      )
    return part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={index}>{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    )
  })
}

/** Markdown mínimo de las respuestas: títulos, listas, tablas, citas y párrafos. */
function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = []
  let list: ReactNode[] = []
  let rows: string[][] = []
  const flush = () => {
    if (rows.length) {
      const [head, ...body] = rows
      blocks.push(
        <table key={`t${blocks.length}`}>
          <thead>
            <tr>
              {head.map((cell, index) => (
                <th key={index}>{inline(cell)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, index) => (
              <tr key={index}>
                {row.map((cell, column) => (
                  <td key={column}>{inline(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      )
    }
    rows = []
    if (list.length) blocks.push(<ul key={`l${blocks.length}`}>{list}</ul>)
    list = []
  }
  source.split('\n').forEach((raw, index) => {
    const line = raw.trimEnd()
    const row = /^\s*\|(.+)\|$/.exec(line)
    if (row) {
      if (list.length) flush()
      const cells = row[1].split('|').map(cell => cell.trim())
      // La línea |---|---| solo separa la cabecera.
      if (!cells.every(cell => /^:?-+:?$/.test(cell))) rows.push(cells)
      return
    }
    if (rows.length) flush()
    const item = /^\s*(?:[-*•]|\d+\.)\s+(.*)$/.exec(line)
    if (item) return void list.push(<li key={index}>{inline(item[1])}</li>)
    flush()
    if (!line.trim()) return
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    if (heading) return void blocks.push(<h4 key={index}>{inline(heading[1])}</h4>)
    const quote = /^>\s?(.*)$/.exec(line)
    if (quote) return void blocks.push(<blockquote key={index}>{inline(quote[1])}</blockquote>)
    blocks.push(<p key={index}>{inline(line)}</p>)
  })
  flush()
  return <>{blocks}</>
}

/** Conversación abierta: se recupera al recargar la página tras guardar un borrador. */
const threadKey = 'cms-assistant-thread'
const remember = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(threadKey, id)
    else sessionStorage.removeItem(threadKey)
  } catch {
    // Sin almacenamiento, la conversación se abre desde la lista.
  }
}

export function Chat({
  apiUrl,
  page,
  text,
}: {
  apiUrl: string
  page: OpenPage | null
  text: ReturnType<typeof messagesFor>
}) {
  const api = useMemo(() => browserApi(apiUrl, 'assistant'), [apiUrl])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [thread, setThread] = useState<Thread | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  // Al terminar una respuesta importa la página abierta entonces, no la de cuando se preguntó.
  const current = useRef(page)
  useEffect(() => {
    current.current = page
  }, [page])

  const loadConversations = useCallback(
    () =>
      result(api.GET('/v1/assistant/conversations'))
        .then(body => setConversations(body.conversations))
        .catch(failure => {
          setConversations([])
          setError(explain(failure, text))
        }),
    [api, text],
  )

  const open = useCallback(
    async (id: string) => {
      setError(null)
      try {
        setThread(await result(api.GET('/v1/assistant/conversations/{id}/messages', { params: { path: { id } } })))
        remember(id)
      } catch (failure) {
        remember(null)
        setError(explain(failure, text))
      }
    },
    [api, text],
  )

  useEffect(() => {
    void loadConversations()
    const last = sessionStorage.getItem(threadKey)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- recupera la conversación de antes de recargar
    if (last) void open(last)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- solo al abrir la barra
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [thread?.messages.length, busy, error])

  async function send(value: string) {
    const message = value.trim()
    if (!message || busy) return
    setBusy(true)
    setError(null)
    setDraft('')
    const before = thread ?? { id: '', messages: [] }
    setThread({ ...before, saved: false, messages: [...before.messages, { role: 'user', text: message }] })
    try {
      const id = before.id || (await result(api.POST('/v1/assistant/conversations'))).id
      const reply = await result(
        api.POST('/v1/assistant/conversations/{id}/messages', {
          params: { path: { id } },
          body: { text: message, ...(page ? { pageId: page.id } : {}) },
        }),
      )
      setThread(reply)
      remember(id)
      if (!before.id) void loadConversations()
      // El formulario abierto sigue con los textos de antes y, al autoguardar, los repondría.
      if (reply.saved && current.current && !current.current.modified) window.location.reload()
    } catch (failure) {
      setThread(before.id ? before : null)
      setDraft(message)
      setError(explain(failure, text))
    } finally {
      setBusy(false)
    }
  }

  const ideas = page ? text.assistantPageIdeas : text.assistantIdeas

  return (
    <>
      <div className="cms-assistant__tools">
        <button
          type="button"
          onClick={() => {
            setThread(null)
            setError(null)
            remember(null)
          }}
          disabled={busy || !thread}
        >
          {text.assistantNew}
        </button>
        {conversations.length > 0 && (
          <select
            aria-label={text.assistantHistory}
            value={conversations.some(({ id }) => id === thread?.id) ? thread?.id : ''}
            disabled={busy}
            onChange={event => event.target.value && void open(event.target.value)}
          >
            <option value="">{text.assistantHistory}</option>
            {conversations.map(item => (
              <option key={item.id} value={item.id}>
                {`${new Date(item.createdAt).toLocaleDateString()} · ${item.preview || '…'}`}
              </option>
            ))}
          </select>
        )}
      </div>
      {page && (
        <p className="cms-assistant__page">
          {text.assistantPage}: <strong>{page.title || '…'}</strong>
        </p>
      )}
      <div className="cms-assistant__messages" aria-live="polite">
        {!thread?.messages.length && <p className="cms-assistant__empty">{text.assistantEmpty}</p>}
        {thread?.messages.map((message, index) => (
          <article key={index} className={`cms-assistant__message cms-assistant__message--${message.role}`}>
            <header>{message.role === 'user' ? text.assistantYou : text.assistant}</header>
            {message.role === 'user' ? <p>{message.text}</p> : <Markdown source={message.text} />}
          </article>
        ))}
        {busy && <p className="cms-assistant__thinking">{text.assistantThinking}</p>}
        {thread?.saved && !busy && (
          <p className="cms-assistant__saved">
            {page ? text.assistantStale : text.assistantSaved}
            {page && (
              <button type="button" onClick={() => window.location.reload()}>
                {text.assistantReload}
              </button>
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="cms-assistant__error">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      {!busy && (
        <div className="cms-assistant__ideas">
          {ideas.map(({ label, ask }) => (
            <button key={label} type="button" onClick={() => void send(ask)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <form
        className="cms-assistant__form"
        onSubmit={event => {
          event.preventDefault()
          void send(draft)
        }}
      >
        <textarea
          value={draft}
          rows={3}
          maxLength={8000}
          aria-label={text.assistantPlaceholder}
          placeholder={text.assistantPlaceholder}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send(draft)
            }
          }}
        />
        <button type="submit" className="btn btn--style-primary btn--size-small" disabled={busy || !draft.trim()}>
          {text.assistantSend}
        </button>
      </form>
    </>
  )
}
