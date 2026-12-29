'use client'
import { useTranslation } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { cookieSite } from '../../shared/activeSite'
import { messagesFor } from '../shared/messages'

type Result = {
  created: number
  updated: number
  unchanged: number
  rejected: { line: number; text: string }[]
  loops: number[]
}

/**
 * Carga en bloque de redirecciones, en la lista de redirecciones. Pensada para traer de una
 * vez el mapa de direcciones de un sitio anterior: se pega la lista y se cargan en el sitio activo.
 */
export function ImportRedirects() {
  const { i18n } = useTranslation()
  const router = useRouter()
  const text = messagesFor(i18n.language)
  const [value, setValue] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string; result?: Result }>({})

  async function load() {
    const site = cookieSite(document.cookie)
    if (!site) return setState({ error: text.importNeedsSite })
    setState({ busy: true })
    const response = await fetch('/api/redirects/import', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site, text: value }),
    })
    const body = (await response.json().catch(() => null)) as (Result & { errors?: { message: string }[] }) | null
    if (!response.ok || !body) return setState({ error: body?.errors?.[0]?.message ?? text.importFailed })
    setState({ result: body })
    if (!body.rejected.length && !body.loops.length) setValue('')
    router.refresh()
  }

  return (
    <details className="cms-import">
      <summary>{text.importTitle}</summary>
      <p>{text.importHelp}</p>
      <textarea
        rows={6}
        value={value}
        onChange={event => setValue(event.target.value)}
        aria-label={text.importTitle}
        placeholder={'/es/blog/antigua/, https://nuevo.example/guia/nueva/\n/tours/vieja/, /tours/nueva/'}
      />
      <button
        type="button"
        className="btn btn--style-secondary btn--size-small"
        disabled={state.busy || !value.trim()}
        onClick={() => void load()}
      >
        {text.importAction}
      </button>
      {state.result && (
        <p role="status">
          {state.result.created} {text.importDone} · {state.result.updated} {text.importUpdated} ·{' '}
          {state.result.unchanged} {text.importSame}
          {state.result.rejected.length > 0 && (
            <>
              {' '}
              · {state.result.rejected.length} {text.importRejected}:{' '}
              {state.result.rejected
                .slice(0, 8)
                .map(item => item.line)
                .join(', ')}
            </>
          )}
          {state.result.loops.length > 0 && (
            <>
              {' '}
              · {state.result.loops.length} {text.importLoops}: {state.result.loops.slice(0, 8).join(', ')}
            </>
          )}
        </p>
      )}
      {state.error && (
        <p className="cms-import__error" role="alert">
          {state.error}
        </p>
      )}
    </details>
  )
}
