import type { Payload } from 'payload'
import { messagesFor, type Messages } from '../shared/messages'

type Props = {
  payload: Payload
  i18n?: { language?: string }
  user?: { role?: string } | null
  data?: { id?: number | string }
}
type Entry = {
  id: number
  createdAt: string
  action: keyof Messages['actions']
  targetCollection: string
  title?: string | null
  user?: { name?: string; email?: string } | null
  site?: { name?: string } | null
}

async function entries(payload: Payload, userId?: number | string): Promise<Entry[]> {
  const { docs } = await payload.find({
    collection: 'activity',
    overrideAccess: true,
    depth: 1,
    limit: userId ? 15 : 30,
    sort: '-createdAt',
    where: userId ? { user: { equals: userId } } : {},
  })
  return docs as unknown as Entry[]
}

function Table({
  rows,
  text,
  language,
  showUser,
}: {
  rows: Entry[]
  text: Messages
  language: string
  showUser: boolean
}) {
  if (!rows.length) return <p className="cms-activity__empty">{text.noActivity}</p>
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div className="cms-activity__scroll">
      <table className="cms-activity__table">
        <thead>
          <tr>
            <th scope="col">{text.when}</th>
            {showUser && <th scope="col">{text.who}</th>}
            <th scope="col">{text.what}</th>
            <th scope="col">{text.where}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const kind = text.collections[row.targetCollection as keyof Messages['collections']] ?? row.targetCollection
            return (
              <tr key={row.id}>
                <td>
                  <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time>
                </td>
                {showUser && <td>{row.user?.name || row.user?.email || <em>{text.deletedUser}</em>}</td>}
                <td>
                  <span className={`cms-activity__action cms-activity__action--${row.action}`}>
                    {text.actions[row.action]}
                  </span>
                  {row.action !== 'login' && (
                    <>
                      {' '}
                      {kind} <strong>{row.title}</strong>
                    </>
                  )}
                </td>
                <td>{row.site?.name ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Bajo la tabla de usuarios: qué ha pasado en la plataforma, sin un apartado aparte. */
export async function ActivityPanel({ payload, i18n, user }: Props) {
  if (user?.role !== 'admin') return null
  const language = i18n?.language ?? 'es',
    text = messagesFor(language)
  return (
    <section className="cms-activity" aria-labelledby="cms-activity-title">
      <h2 id="cms-activity-title">{text.activity}</h2>
      <Table rows={await entries(payload)} text={text} language={language} showUser />
    </section>
  )
}

/** En la ficha de una cuenta: su propia actividad. */
export async function UserActivity({ payload, i18n, user, data }: Props) {
  if (user?.role !== 'admin' || !data?.id) return null
  const language = i18n?.language ?? 'es',
    text = messagesFor(language)
  return (
    <section className="cms-activity" aria-labelledby="cms-user-activity-title">
      <h2 id="cms-user-activity-title">{text.userActivity}</h2>
      <Table rows={await entries(payload, data.id)} text={text} language={language} showUser={false} />
    </section>
  )
}
