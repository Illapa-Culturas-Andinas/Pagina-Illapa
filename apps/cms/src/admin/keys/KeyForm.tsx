'use client'
import type { NewKey } from '@platform/contracts/client'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { browserApi } from '../shared/browserApi'
import type { Messages } from '../shared/messages'

const scopes = ['content:read', 'leads:read', 'leads:write'] as const
const lifetimes = ['365', '90', '30', ''] as const

type Text = Pick<
  Messages,
  | 'keyNew'
  | 'keyName'
  | 'keyNameHelp'
  | 'keyScopes'
  | 'keyScopeNames'
  | 'keySites'
  | 'keySitesHelp'
  | 'keyKind'
  | 'keyTest'
  | 'keyLive'
  | 'keyExpires'
  | 'keyExpiresOptions'
  | 'keyLimit'
  | 'keyCreate'
  | 'keyFailed'
  | 'keySecretTitle'
  | 'keySecretHelp'
  | 'keyCopy'
  | 'keyCopied'
  | 'keyDone'
>

/** Crear una clave. Su valor completo se enseña una vez, aquí, y no se guarda en ningún sitio. */
export function KeyForm({
  apiUrl,
  sites,
  text,
}: {
  apiUrl: string
  sites: { siteId: string; name: string }[]
  text: Text
}) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'open' | 'busy' | 'error'>('idle')
  const [secret, setSecret] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const chosen = form.getAll('sites').map(String)
    const body: NewKey = {
      name: String(form.get('name')).trim(),
      scopes: scopes.filter(scope => form.getAll('scopes').includes(scope)),
      sites: chosen.length ? chosen : null,
      test: form.get('kind') === 'test',
      rateLimit: Number(form.get('rateLimit')),
      expiresInDays: Number(form.get('expires')) || null,
    }
    setState('busy')
    const created = await browserApi(apiUrl)
      .POST('/v1/keys', { body })
      .then(result => result.data?.secret)
      .catch(() => undefined)
    if (!created) return setState('error')
    setSecret(created)
    setCopied(false)
    setState('idle')
    router.refresh()
  }

  if (secret)
    return (
      <div className="cms-keys__secret" role="status">
        <strong>{text.keySecretTitle}</strong>
        <p>{text.keySecretHelp}</p>
        <code>{secret}</code>
        <span className="cms-keys__actions">
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(secret).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? text.keyCopied : text.keyCopy}
          </button>
          <button type="button" onClick={() => setSecret(null)}>
            {text.keyDone}
          </button>
        </span>
      </div>
    )
  return (
    <details
      className="cms-keys__new"
      open={state !== 'idle'}
      onToggle={event => {
        const { open } = event.currentTarget
        setState(current => (open ? (current === 'idle' ? 'open' : current) : 'idle'))
      }}
    >
      <summary>{text.keyNew}</summary>
      <form onSubmit={submit}>
        <label>
          {text.keyName}
          <input name="name" required maxLength={80} pattern=".*\S.*" autoComplete="off" />
          <small>{text.keyNameHelp}</small>
        </label>
        <fieldset>
          <legend>{text.keyKind}</legend>
          <label>
            <input type="radio" name="kind" value="test" defaultChecked /> {text.keyTest}
          </label>
          <label>
            <input type="radio" name="kind" value="live" /> {text.keyLive}
          </label>
        </fieldset>
        <fieldset>
          <legend>{text.keyScopes}</legend>
          {scopes.map(scope => (
            <label key={scope}>
              <input type="checkbox" name="scopes" value={scope} defaultChecked={scope === 'content:read'} />{' '}
              {text.keyScopeNames[scope]}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>{text.keySites}</legend>
          {sites.map(({ siteId, name }) => (
            <label key={siteId}>
              <input type="checkbox" name="sites" value={siteId} /> {name} ({siteId})
            </label>
          ))}
          <small>{text.keySitesHelp}</small>
        </fieldset>
        <label>
          {text.keyExpires}
          <select name="expires" defaultValue={lifetimes[0]}>
            {lifetimes.map((days, index) => (
              <option key={days} value={days}>
                {text.keyExpiresOptions[index]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {text.keyLimit}
          <input name="rateLimit" type="number" required min={1} max={6000} defaultValue={120} />
        </label>
        {state === 'error' && <p role="alert">{text.keyFailed}</p>}
        <span className="cms-keys__actions">
          <button type="submit" disabled={state === 'busy'}>
            {text.keyCreate}
          </button>
        </span>
      </form>
    </details>
  )
}
