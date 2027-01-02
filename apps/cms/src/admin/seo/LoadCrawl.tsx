'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { crawlHost, readCrawl } from './crawl'
import { seoMessagesFor } from './messages'

/** Carga la exportación de Screaming Frog: se resume aquí, en el navegador, y solo se guarda el resumen. */
export function LoadCrawl({ site, hosts, language }: { site: number; hosts: string[]; language: string }) {
  const text = seoMessagesFor(language)
  const router = useRouter()
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})

  async function load(file: File) {
    setState({ busy: true })
    try {
      const content = await file.text()
      const crawl = readCrawl(content)
      if (!crawl) return setState({ error: text.crawlBad })
      if (!hosts.includes(crawlHost(content))) return setState({ error: text.crawlForeign })
      const response = await fetch('/api/crawls', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site, ...crawl }),
      })
      if (!response.ok) return setState({ error: text.crawlFailed })
      setState({})
      router.refresh()
    } catch {
      setState({ error: text.crawlFailed })
    }
  }

  return (
    <div className="cms-results__load">
      <label>
        {text.crawlFile}
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={state.busy}
          onChange={event => {
            const file = event.target.files?.[0]
            // Se vacía para poder cargar otra vez el mismo archivo.
            event.target.value = ''
            if (file) void load(file)
          }}
        />
      </label>
      <span role="status">{state.busy && text.crawlBusy}</span>
      {state.error && (
        <p className="cms-results__error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  )
}
