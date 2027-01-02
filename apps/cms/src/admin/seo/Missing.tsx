'use client'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { seoMessagesFor } from './messages'

/** Resuelve una dirección que no existe: la lleva a una página del sitio o la quita de la lista. */
export function FixMissing({ id, site, from, language }: { id: number; site: number; from: string; language: string }) {
  const text = seoMessagesFor(language)
  const router = useRouter()
  const [state, setState] = useState<{ busy?: boolean; failed?: boolean }>({})

  async function send(url: string, method: string, body?: object) {
    setState({ busy: true })
    try {
      const response = await fetch(url, {
        method,
        credentials: 'include',
        ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      })
      if (!response.ok) return setState({ failed: true })
      setState({})
      router.refresh()
    } catch {
      setState({ failed: true })
    }
  }
  const redirect = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const to = String(new FormData(event.currentTarget).get('to') ?? '').trim()
    void send('/api/redirects', 'POST', { site, from, to })
  }

  return (
    <form className="cms-results__form" onSubmit={redirect}>
      <input
        name="to"
        required
        pattern="(/|https?://).*"
        placeholder="/tours/"
        title={text.missingShape}
        aria-label={text.missingTo(from)}
        disabled={state.busy}
      />
      <button type="submit" className="btn btn--style-primary btn--size-small" disabled={state.busy}>
        {text.missingRedirect}
      </button>
      <button
        type="button"
        className="btn btn--style-secondary btn--size-small"
        disabled={state.busy}
        onClick={() => void send(`/api/missing-paths/${id}`, 'DELETE')}
      >
        {text.missingDrop}
      </button>
      {state.failed && (
        <span className="cms-results__error" role="alert">
          {text.missingFailed}
        </span>
      )}
    </form>
  )
}
