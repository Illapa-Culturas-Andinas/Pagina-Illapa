'use client'
import { useFormFields, useTranslation } from '@payloadcms/ui'
import { messagesFor } from '../shared/messages'

const fields = { title: 'title', excerpt: 'excerpt', image: 'image', description: 'seo.description' } as const

/** Lo principal de una página y si ya está, para no publicarla a medias. Solo avisa: no impide publicar. */
export function Ready() {
  const text = messagesFor(useTranslation().i18n.language)
  const filled = useFormFields(([form]) =>
    Object.values(fields)
      .map(path => (form[path]?.value ? '1' : '0'))
      .join(''),
  )
  return (
    <section className="cms-ready">
      <h3>{text.readyTitle}</h3>
      {filled.includes('0') ? (
        <ul>
          {(Object.keys(fields) as (keyof typeof fields)[]).map((name, index) => {
            const done = filled[index] === '1'
            return (
              <li key={name} data-done={done}>
                <span aria-hidden="true">{done ? '✓' : '○'}</span>
                <span>
                  {text.readyItems[name]}
                  <span className="cms-ready__state"> ({done ? text.readyYes : text.readyNo})</span>
                  {!done && name !== 'title' && <small>{text.readyTab}</small>}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p>✓ {text.readyDone}</p>
      )}
    </section>
  )
}
