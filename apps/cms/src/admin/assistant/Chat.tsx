'use client'
import Link from 'next/link'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { browserApi } from '../shared/browserApi'

type Text = {
  assistant: string
  assistantNew: string
  assistantHistory: string
  assistantEmpty: string
  assistantPlaceholder: string
  assistantSend: string
  assistantThinking: string
  assistantError: string
  assistantTimeout: string
  assistantLimit: string
  assistantYou: string
  assistantPage: string
  assistantOpenPage: string
  assistantSaved: string
}
type Message = { role: 'user' | 'assistant'; text: string }
type Conversation = { id: string; createdAt: string; preview?: string | null }
type Thread = { id: string; messages: Message[]; saved?: boolean }

/** Lo que devolvió la API, o un error con el código que dio (`timeout`, `busy`…). */
async function result<T>(call: Promise<{ data?: T; error?: { code?: string } }>): Promise<T> {
  const { data, error } = await call
  if (!data) throw new Error(error?.code ?? 'error')
  return data
}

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

export function Chat({
  apiUrl,
  page,
  text,
}: {
  apiUrl: string
  page: { id: number; title: string } | null
  text: Text
}) {
  const api = useMemo(() => browserApi(apiUrl, 'assistant'), [apiUrl])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [thread, setThread] = useState<Thread | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const loadConversations = useCallback(
    () =>
      result(api.GET('/v1/assistant/conversations'))
        .then(body => setConversations(body.conversations))
        .catch(() => setConversations([])),
    [api],
  )

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [thread?.messages.length, busy])

  async function open(id: string) {
    setError(null)
    try {
      setThread(await result(api.GET('/v1/assistant/conversations/{id}/messages', { params: { path: { id } } })))
    } catch {
      setError(text.assistantError)
    }
  }

  async function send() {
    const message = draft.trim()
    if (!message || busy) return
    setBusy(true)
    setError(null)
    setDraft('')
    const current = thread ?? { id: '', messages: [] }
    setThread({ ...current, messages: [...current.messages, { role: 'user', text: message }] })
    try {
      const id = current.id || (await result(api.POST('/v1/assistant/conversations'))).id
      const reply = await result(
        api.POST('/v1/assistant/conversations/{id}/messages', {
          params: { path: { id } },
          body: { text: message, ...(page ? { pageId: page.id } : {}) },
        }),
      )
      setThread(reply)
      if (!current.id) void loadConversations()
    } catch (failure) {
      setThread(current.id ? current : null)
      setDraft(message)
      const code = failure instanceof Error ? failure.message : ''
      setError(
        code === 'timeout'
          ? text.assistantTimeout
          : code === 'rate_limited'
            ? text.assistantLimit
            : text.assistantError,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cms-assistant__layout">
      <aside className="cms-assistant__history">
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          onClick={() => {
            setThread(null)
            setError(null)
          }}
        >
          {text.assistantNew}
        </button>
        {conversations.length > 0 && <h4>{text.assistantHistory}</h4>}
        <ul>
          {conversations.map(item => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={thread?.id === item.id}
                onClick={() => void open(item.id)}
                title={item.preview ?? ''}
              >
                <span>{item.preview || '…'}</span>
                <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section className="cms-assistant__chat">
        {page && (
          <p className="cms-assistant__page">
            {text.assistantPage}: <strong>{page.title}</strong> ·{' '}
            <Link href={`/admin/collections/pages/${page.id}`}>{text.assistantOpenPage}</Link>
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
          {thread?.saved && !busy && <p className="cms-assistant__saved">{text.assistantSaved}</p>}
          {error && (
            <p role="alert" className="cms-assistant__error">
              {error}
            </p>
          )}
          <div ref={end} />
        </div>
        <form
          className="cms-assistant__form"
          onSubmit={event => {
            event.preventDefault()
            void send()
          }}
        >
          <textarea
            value={draft}
            rows={3}
            maxLength={8000}
            placeholder={text.assistantPlaceholder}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <button type="submit" className="btn btn--style-primary btn--size-small" disabled={busy || !draft.trim()}>
            {text.assistantSend}
          </button>
        </form>
      </section>
    </div>
  )
}
