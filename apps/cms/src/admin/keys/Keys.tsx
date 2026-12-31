import type { AdminViewServerProps } from 'payload'
import { adminRecords, panelDate, PanelView, RemoteList } from '../shared/PanelView'
import { KeyForm } from './KeyForm'
import { KeyRevoke } from './KeyRevoke'

/** Claves con las que otras empresas y sistemas usan la API: crear, revisar su uso y anular. */
export async function KeysView(props: AdminViewServerProps) {
  const { req, language, text, isAdmin, apiUrl, items } = await adminRecords(props, (api, signal) =>
    api.GET('/v1/keys', { signal }),
  )
  const date = panelDate(language)
  const day = (value: string | null, none: string) => (value ? date.format(new Date(value)) : none)
  const sites = isAdmin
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
        {text.keysLead}{' '}
        {apiUrl && (
          <a href={`${apiUrl}/docs`} target="_blank" rel="noreferrer">
            {text.keysDocs}
          </a>
        )}
      </p>
      {isAdmin && Array.isArray(items) && (
        <KeyForm
          apiUrl={apiUrl}
          sites={sites.docs.map(({ siteId, name }) => ({ siteId, name }))}
          text={{
            keyNew: text.keyNew,
            keyName: text.keyName,
            keyNameHelp: text.keyNameHelp,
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
        allowed={isAdmin}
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
                  <dt>{text.keyScopes}</dt>
                  <dd>{item.scopes.map(scope => text.keyScopeNames[scope]).join(' · ')}</dd>
                  <dt>{text.keySites}</dt>
                  <dd>{item.sites?.join(' · ') ?? text.allSites}</dd>
                  <dt>{text.keyLimit}</dt>
                  <dd>{item.rateLimit}</dd>
                  <dt>{text.keyExpires}</dt>
                  <dd>{day(item.expiresAt, text.keyNeverExpires)}</dd>
                  <dt>{text.keyLastUsed}</dt>
                  <dd>{day(item.lastUsedAt, text.keyNeverUsed)}</dd>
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
