'use client'
import type { Seo } from '@platform/contracts/client'
import { useState, type FormEvent } from 'react'
import { browserApi } from '../shared/browserApi'
import { seoMessagesFor } from './messages'

type Result = Seo['SeoSpeed']
type Language = 'es' | 'en' | 'pt'

const ratingOf = (score: number) => (score >= 90 ? 'good' : score >= 50 ? 'improve' : 'poor')

/** Mide una página del sitio con PageSpeed y dice qué arreglar. */
export function Speed({ apiUrl, siteUrl, language }: { apiUrl: string; siteUrl: string; language: string }) {
  const text = seoMessagesFor(language)
  const [url, setUrl] = useState(siteUrl)
  const [device, setDevice] = useState<Result['device']>('mobile')
  const [state, setState] = useState<{ busy?: boolean; error?: string; result?: Result }>({})

  async function measure(event: FormEvent) {
    event.preventDefault()
    setState({ busy: true })
    try {
      const { data, error } = await browserApi(apiUrl, 'seo').GET('/v1/seo/speed', {
        params: { query: { url: url.trim(), device, language: language as Language } },
      })
      if (data) return setState({ result: data })
      const known = { invalid_request: text.speedForeign, rate_limited: text.speedLimit, speed_off: text.states.off }
      setState({ error: known[error?.code as keyof typeof known] ?? text.speedFailed })
    } catch {
      setState({ error: text.speedFailed })
    }
  }

  return (
    <>
      <form className="cms-results__form" onSubmit={event => void measure(event)}>
        <input
          type="url"
          required
          value={url}
          aria-label={text.speedUrl}
          onChange={event => setUrl(event.target.value)}
        />
        <select
          value={device}
          aria-label={text.speed}
          onChange={event => setDevice(event.target.value as Result['device'])}
        >
          <option value="mobile">{text.speedMobile}</option>
          <option value="desktop">{text.speedDesktop}</option>
        </select>
        <button type="submit" className="btn btn--style-primary btn--size-small" disabled={state.busy}>
          {text.speedRun}
        </button>
      </form>
      <p role="status">{state.busy && text.speedRunning}</p>
      {state.error && (
        <p className="cms-results__error" role="alert">
          {state.error}
        </p>
      )}
      {state.result && <SpeedResult result={state.result} language={language} />}
    </>
  )
}

function SpeedResult({ result, language }: { result: Result; language: string }) {
  const text = seoMessagesFor(language)
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 2 })
  const seconds = (ms: number) => `${number.format(ms / 1000)} s`
  const { scores, field } = result
  const vitals =
    field &&
    ([
      ['lcp', seconds],
      ['inp', seconds],
      ['cls', number.format],
    ] as const)
  return (
    <>
      <ul className="cms-results__figures">
        {(['performance', 'seo', 'accessibility', 'bestPractices'] as const).map(name => {
          const score = scores[name]
          return (
            <li key={name}>
              <span>{text.scores[name]}</span>
              <strong>{score ?? '—'}</strong>
              {score !== null && <small data-rating={ratingOf(score)}>{text.ratings[ratingOf(score)]}</small>}
            </li>
          )
        })}
      </ul>
      {vitals ? (
        <>
          <h3>{field.source === 'page' ? text.fieldPage : text.fieldOrigin}</h3>
          <ul className="cms-results__figures">
            {vitals.map(([name, format]) => {
              const vital = field[name]
              return (
                vital && (
                  <li key={name}>
                    <span>
                      {text[name]} ({name.toUpperCase()})
                    </span>
                    <strong>{format(vital.value)}</strong>
                    <small data-rating={vital.rating}>{text.ratings[vital.rating]}</small>
                  </li>
                )
              )
            })}
          </ul>
        </>
      ) : (
        <p>{text.fieldNone}</p>
      )}
      <h3>{text.fixes}</h3>
      {result.fixes.length ? (
        <ol className="cms-results__fixes">
          {result.fixes.map(({ title, detail }) => (
            <li key={title}>
              {title} {detail && <small>{detail}</small>}
            </li>
          ))}
        </ol>
      ) : (
        <p>{text.fixesNone}</p>
      )}
    </>
  )
}
