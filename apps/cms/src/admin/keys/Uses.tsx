import type { KeySignal } from '@platform/contracts/client'
import Link from 'next/link'
import type { AdminViewServerProps } from 'payload'
import { apiAccess } from '../../shared/access'
import { adminRecords, panelDate, PanelView } from '../shared/PanelView'

const periods = [1, 7, 30, 90] as const

/** Qué se hace con cada clave de la API y lo que merece una revisión. Un programador ve solo lo suyo. */
export async function UsesView(props: AdminViewServerProps) {
  const asked = (name: string) => {
    const value = props.searchParams?.[name]
    return typeof value === 'string' ? value : undefined
  }
  const days = periods.find(period => String(period) === asked('days')) ?? 7
  const keyId = /^([0-9a-f]{12}|crm)$/.test(asked('key') ?? '') ? asked('key') : undefined
  const read: { signals: KeySignal[] } = { signals: [] }
  const { req, language, text, items } = await adminRecords(
    props,
    async (api, signal) => {
      const { data } = await api.GET('/v1/keys/uses', { params: { query: { days, keyId } }, signal })
      read.signals = data?.signals ?? []
      return { data }
    },
    user => apiAccess(user) !== null,
  )
  const date = panelDate(language)
  const number = new Intl.NumberFormat(language)
  const link = (query: { days?: number; key?: string }) =>
    `/admin/uso-api?${new URLSearchParams(Object.entries(query).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])))}`
  const nameOf = ({ keyId: id, name, owner }: Pick<KeySignal, 'keyId' | 'name' | 'owner'>) =>
    id ? [name ?? id, owner].filter(Boolean).join(' · ') : text.usesUnknown
  const actions: Record<string, string> = text.useActions
  const results: Record<string, string> = text.useResults
  const columns = text.usesColumns
  const notice =
    apiAccess(req.user) === null
      ? text.keysDenied
      : items === 'off'
        ? text.keysOff
        : items === 'error'
          ? text.keysError
          : null
  return (
    <PanelView view={props} className="cms-inquiries cms-uses" title={text.uses}>
      <p className="cms-inquiries__lead">{text.usesLead}</p>
      {notice || !Array.isArray(items) ? (
        <p>{notice}</p>
      ) : (
        <>
          <section className="cms-uses__signals" data-empty={read.signals.length ? undefined : 'true'}>
            <h2>{text.signals}</h2>
            {read.signals.length ? (
              <>
                <p>{text.signalsLead}</p>
                <ul>
                  {read.signals.map(signal => (
                    <li key={`${signal.kind}${signal.keyId}${signal.lastAt}`}>
                      <strong>{nameOf(signal)}</strong> {text.signalKinds[signal.kind](signal.count)}{' '}
                      {signal.keyId && (
                        <Link prefetch={false} href={link({ days: 1, key: signal.keyId })}>
                          {text.keySeeUses}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{text.signalsNone}</p>
            )}
          </section>
          <nav className="cms-uses__periods" aria-label={text.uses}>
            {periods.map(period => (
              <Link
                key={period}
                prefetch={false}
                href={link({ days: period, key: keyId })}
                aria-current={period === days ? 'true' : undefined}
              >
                {text.usesDays[period]}
              </Link>
            ))}
            {keyId && (
              <Link prefetch={false} href={link({ days })}>
                {text.usesAllKeys}
              </Link>
            )}
          </nav>
          {items.length ? (
            <div className="cms-uses__table">
              <table>
                <thead>
                  <tr>
                    {Object.entries(columns).map(([name, label]) => (
                      <th key={name} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map(use => (
                    <tr key={[use.hour, use.keyId, use.action, use.status].join()}>
                      <td>
                        <time dateTime={use.lastAt}>{date.format(new Date(use.hour))}</time>
                      </td>
                      <td>{nameOf(use)}</td>
                      <td title={use.action}>{actions[use.action] ?? use.action}</td>
                      <td data-failed={use.status >= 400 ? 'true' : undefined}>
                        {use.status < 400 ? text.useResults.ok : (results[use.status] ?? text.useResults.failed)}
                      </td>
                      <td>{number.format(use.requests)}</td>
                      <td>{number.format(use.records)}</td>
                      <td>{number.format(use.origins)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>{text.usesEmpty}</p>
          )}
        </>
      )}
    </PanelView>
  )
}
