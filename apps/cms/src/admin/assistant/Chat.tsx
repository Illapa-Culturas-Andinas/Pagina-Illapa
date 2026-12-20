'use client'
import Link from 'next/link'
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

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
  assistantYou: string
  assistantPage: string
  assistantOpenPage: string
  assistantSaved: string
}
type Message = { role: 'user' | 'assistant'; text: string }
type Conversation = { id: string; createdAt: string; preview?: string | null }
type Thread = { id: string; messages: Message[]; saved?: boolean }

const api = '/api/assistant'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, { credentials: 'include', ...init })
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null
  if (!response.ok || !body) throw new Error(body?.error ?? 'error')
  return body
}

/** Negritas (**texto**) dentro de una línea. Sin HTML: el texto del modelo nunca se inyecta. */
function inline(line: string): ReactNode[] {
  return line
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    )
}

/** Markdown mínimo de las respuestas: títulos, listas, citas y párrafos. */
function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = []
  let list: ReactNode[] = []
  const flush = () => {
    if (list.length) blocks.push(<ul key={`l${blocks.length}`}>{list}</ul>)
    list = []
  }
  source.split('\n').forEach((raw, index) => {
    const line = raw.trimEnd()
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

export function Chat({ page, text }: { page: { id: number; title: string } | null; text: Text }) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [thread, setThread] = useState<Thread | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  const loadConversations = useCallback(
    () =>
      call<{ conversations: Conversation[] }>('/conversations')
        .then(body => setConversations(body.conversations))
        .catch(() => setConversations([])),
    [],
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
      setThread(await call<Thread>(`/conversations/${id}`))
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
      const id = current.id || (await call<{ id: string }>('/conversations', { method: 'POST' })).id
      const reply = await call<Thread>(`/conversations/${id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message, pageId: page?.id }),
      })
      setThread(reply)
      if (!current.id) void loadConversations()
    } catch (failure) {
      setThread(current.id ? current : null)
      setDraft(message)
      setError(failure instanceof Error && failure.message === 'timeout' ? text.assistantTimeout : text.assistantError)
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
