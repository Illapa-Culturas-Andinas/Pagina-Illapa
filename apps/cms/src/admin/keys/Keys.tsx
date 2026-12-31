import Link from 'next/link'
import type { AdminViewServerProps } from 'payload'
import { apiAccess } from '../../shared/access'
import { adminRecords, panelDate, PanelView, RemoteList } from '../shared/PanelView'
import { KeyForm } from './KeyForm'
import { KeyRevoke } from './KeyRevoke'

/** Claves con las que otras empresas y sistemas usan la API: crear, revisar su uso y anular. */
export async function KeysView(props: AdminViewServerProps) {
  const { req, language, text, apiUrl, items } = await adminRecords(
    props,
    (api, signal) => api.GET('/v1/keys', { signal }),
    user => apiAccess(user) !== null,
  )
  const access = apiAccess(req.user)
  const date = panelDate(language)
  const day = (value: string | null, none: string) => (value ? date.format(new Date(value)) : none)
  const sites = access
    ? await req.payload.find({
        collection: 'sites',
        req,
        depth: 0,
        limit: 50,
        sort: 'siteId',
        select: { siteId: true, name: true },
      })
    : { docs: [] }
  const now = new Date().toISOString()
  return (
    <PanelView view={props} className="cms-inquiries cms-keys" title={text.keys}>
      <p className="cms-inquiries__lead">
        {access === 'own' ? text.keysLeadOwn : text.keysLead}{' '}
        {apiUrl && (
          <a href={`${apiUrl}/docs`} target="_blank" rel="noreferrer">
            {text.keysDocs}
          </a>
        )}
      </p>
      {access && Array.isArray(items) && (
        <KeyForm
          apiUrl={apiUrl}
          own={access === 'own'}
          sites={sites.docs.map(({ siteId, name }) => ({ siteId, name }))}
          text={{
            keyNew: text.keyNew,
            keyName: text.keyName,
            keyNameOwn: text.keyNameOwn,
            keyNameHelp: text.keyNameHelp,
            keyLeadsAdmin: text.keyLeadsAdmin,
            keyTry: text.keyTry,
            keyScopes: text.keyScopes,
            keyScopeNames: text.keyScopeNames,
            keySites: text.keySites,
            keySitesHelp: text.keySitesHelp,
            keyKind: text.keyKind,
            keyTest: text.keyTest,
            keyLive: text.keyLive,
            keyExpires: text.keyExpires,
            keyExpiresOptions: text.keyExpiresOptions,
            keyLimit: text.keyLimit,
            keyCreate: text.keyCreate,
            keyFailed: text.keyFailed,
            keySecretTitle: text.keySecretTitle,
            keySecretHelp: text.keySecretHelp,
            keyCopy: text.keyCopy,
            keyCopied: text.keyCopied,
            keyDone: text.keyDone,
          }}
        />
      )}
      <RemoteList
        items={items}
        allowed={access !== null}
        text={{ denied: text.keysDenied, off: text.keysOff, error: text.keysError, empty: text.keysEmpty }}
      >
        {list =>
          list.map(item => {
            const ended = item.revokedAt
              ? text.keyRevoked
              : item.expiresAt && item.expiresAt < now
                ? text.keyEnded
                : null
            return (
              <li key={item.id} className={ended ? 'cms-keys__ended' : undefined}>
                <header>
                  <strong>{item.name}</strong>
                  <code>{`api_${item.test ? 'test' : 'live'}_${item.id}_…`}</code>
                  <span>{ended ?? (item.test ? text.keyTest : text.keyLive)}</span>
                  <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
                </header>
                <dl className="cms-claims__data">
                  {access === 'all' && item.owner && (
                    <>
                      <dt>{text.keyOwner}</dt>
                      <dd>{item.owner}</dd>
                    </>
                  )}
                  <dt>{text.keyScopes}</dt>
                  <dd>{item.scopes.map(scope => text.keyScopeNames[scope]).join(' · ')}</dd>
                  <dt>{text.keySites}</dt>
                  <dd>{item.sites?.join(' · ') ?? text.allSites}</dd>
                  <dt>{text.keyLimit}</dt>
                  <dd>{item.rateLimit}</dd>
                  <dt>{text.keyExpires}</dt>
                  <dd>{day(item.expiresAt, text.keyNeverExpires)}</dd>
                  <dt>{text.keyLastUsed}</dt>
                  <dd>
                    {day(item.lastUsedAt, text.keyNeverUsed)}
                    {item.lastUsedAt && (
                      <>
                        {' · '}
                        <Link prefetch={false} href={`/admin/uso-api?key=${item.id}&days=30`}>
                          {text.keySeeUses}
                        </Link>
                      </>
                    )}
                  </dd>
                </dl>
                {!ended && (
                  <footer>
                    <KeyRevoke
                      id={item.id}
                      apiUrl={apiUrl}
                      text={{
                        remove: text.keyRevoke,
                        removeConfirm: text.keyRevokeConfirm,
                        yes: text.keyRevokeYes,
                        no: text.no,
                        removeFailed: text.keyFailed,
                      }}
                    />
                  </footer>
                )}
              </li>
            )
          })
        }
      </RemoteList>
    </PanelView>
  )
}
