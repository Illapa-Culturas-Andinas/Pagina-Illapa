'use client'
import { useFormFields, useTranslation } from '@payloadcms/ui'
import { messagesFor } from '../shared/messages'
import { pageChecks } from './checks'

/** Lo principal de una página, lo que ayuda a encontrarla y si ya está. Solo avisa: no impide publicar. */
export function Ready() {
  const text = messagesFor(useTranslation().i18n.language)
  // Como texto, para no volver a pintar en cada tecla.
  const { main, search, hidden } = JSON.parse(
    useFormFields(([form]) => JSON.stringify(pageChecks(form))),
  ) as ReturnType<typeof pageChecks>
  const item = (name: string, label: string, done: boolean, where?: string) => (
    <li key={name} data-done={done}>
      <span aria-hidden="true">{done ? '✓' : '○'}</span>
      <span>
        {label}
        <span className="cms-ready__state"> ({done ? text.readyYes : text.readyNo})</span>
        {!done && where && <small>{where}</small>}
      </span>
    </li>
  )
  return (
    <section className="cms-ready">
      <h3>{text.readyTitle}</h3>
      {main.every(([, done]) => done) ? (
        <p className="cms-ready__done">✓ {text.readyDone}</p>
      ) : (
        <ul>
          {main.map(([name, done]) =>
            item(name, text.readyItems[name], done, name === 'title' ? undefined : text.readyTab),
          )}
        </ul>
      )}
      <h3>{text.searchTitle}</h3>
      {hidden ? (
        <p>{text.searchHidden}</p>
      ) : (
        <>
          <ul>{search.map(([name, done]) => item(name, text.searchItems[name], done))}</ul>
          <small>{text.searchNote}</small>
        </>
      )}
    </section>
  )
}
