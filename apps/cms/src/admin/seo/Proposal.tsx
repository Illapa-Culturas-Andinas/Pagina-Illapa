'use client'
import type { SeoProposal } from '@platform/contracts/client'
import { useId, useState, type ReactNode } from 'react'
import { searchLengths, type Question, type ReviewedPage } from './review'
import type { SeoTexts } from './texts'

const names = ['keyword', 'title', 'description', 'excerpt'] as const
type Name = (typeof names)[number]
const limits: Partial<Record<Name, number>> = {
  title: searchLengths.title,
  description: searchLengths.description,
  excerpt: searchLengths.excerpt,
}
/** Lo que la persona aceptó, ya corregido por ella. */
export type Accepted = Partial<Record<Name, string>> & { faq: Question[]; notes: string[] }
export type Current = Record<Name, string>

/** Lo que hoy leen los buscadores: sin título o descripción propios, usan el de la página y el resumen. */
export const currentOf = (page: ReviewedPage): Current => ({
  keyword: page.seo?.keyword ?? '',
  title: page.seo?.title || page.title || '',
  description: page.seo?.description || page.excerpt || '',
  excerpt: page.excerpt ?? '',
})

/** Lo vacío y lo que no tiene buen largo se propone marcado; lo que ya está bien, no: quizá ya posiciona. */
function worthChanging(name: Name, now: string) {
  const size = now.trim().length
  if (name === 'title') return size === 0 || size > searchLengths.title
  if (name === 'description') return size < searchLengths.descriptionMin || size > searchLengths.description
  return size === 0
}

type Item = Question & { on: boolean }

/** Lo que propone la IA para una página: cada texto se corrige, se marca o se deja. Nada se usa sin aceptarlo. */
export function Proposal({
  proposal,
  current,
  canAsk,
  text,
  children,
}: {
  proposal: SeoProposal
  current: Current
  /** La página admite preguntas frecuentes. */
  canAsk: boolean
  text: SeoTexts
  /** Botones para usar lo aceptado. */
  children: (accepted: Accepted) => ReactNode
}) {
  const id = useId()
  const [fields, setFields] = useState(() =>
    names.map(name => ({ name, value: proposal[name], on: worthChanging(name, current[name]) })),
  )
  const [questions, setQuestions] = useState<Item[]>(() => proposal.faq.map(item => ({ ...item, on: true })))
  const [note, setNote] = useState(false)
  const change = (index: number, values: Partial<Item>) =>
    setQuestions(all => all.map((item, at) => (at === index ? { ...item, ...values } : item)))

  const accepted: Accepted = {
    ...Object.fromEntries(
      fields.filter(field => field.on && field.value.trim()).map(field => [field.name, field.value.trim()]),
    ),
    faq: canAsk
      ? questions
          .map(({ question, answer, on }) => ({ question: question.trim(), answer: answer.trim(), on }))
          .filter(({ question, answer, on }) => on && question && answer)
          .map(({ question, answer }) => ({ question, answer }))
      : [],
    notes: note ? proposal.missing : [],
  }
  return (
    <div className="cms-proposal">
      {fields.map(({ name, value, on }) => {
        const max = limits[name]
        return (
          <div key={name} className="cms-proposal__field">
            <label>
              <input
                type="checkbox"
                checked={on}
                onChange={({ target }) =>
                  setFields(all => all.map(field => (field.name === name ? { ...field, on: target.checked } : field)))
                }
              />
              <span id={`${id}-${name}`}>{text.fields[name]}</span>
            </label>
            <textarea
              rows={name === 'keyword' || name === 'title' ? 1 : 3}
              aria-labelledby={`${id}-${name}`}
              value={value}
              maxLength={name === 'keyword' ? 120 : name === 'excerpt' ? 300 : undefined}
              onChange={({ target }) =>
                setFields(all =>
                  all.map(field => (field.name === name ? { ...field, value: target.value, on: true } : field)),
                )
              }
            />
            <small>
              {max && <span data-over={value.trim().length > max}>{text.characters(value.trim().length, max)} · </span>}
              {text.now} {current[name] || text.empty}
            </small>
          </div>
        )
      })}
      {proposal.faq.length > 0 && (
        <fieldset>
          <legend>{text.questions}</legend>
          {!canAsk && <p>{text.questionsFixed}</p>}
          {canAsk &&
            questions.map((item, index) => (
              <div key={index} className="cms-proposal__question">
                <input
                  type="checkbox"
                  aria-label={item.question}
                  checked={item.on}
                  onChange={({ target }) => change(index, { on: target.checked })}
                />
                <div>
                  <input
                    type="text"
                    aria-label={text.question}
                    value={item.question}
                    onChange={({ target }) => change(index, { question: target.value })}
                  />
                  <textarea
                    rows={3}
                    aria-label={text.answer}
                    value={item.answer}
                    onChange={({ target }) => change(index, { answer: target.value })}
                  />
                </div>
              </div>
            ))}
        </fieldset>
      )}
      {proposal.missing.length > 0 && (
        <section>
          <h4>{text.missing}</h4>
          <p>{text.missingLead}</p>
          <ul>
            {proposal.missing.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <label>
            <input type="checkbox" checked={note} onChange={({ target }) => setNote(target.checked)} />
            <span>{text.missingNote}</span>
          </label>
        </section>
      )}
      <div className="cms-proposal__actions">{children(accepted)}</div>
    </div>
  )
}

/** Las preguntas para el equipo, al final de sus notas, con sitio para responder. */
export const notesWith = (notes: string | null | undefined, questions: readonly string[]) =>
  [notes?.trim(), ...questions.map(question => `${question}\n→ `)].filter(Boolean).join('\n\n').slice(0, 6000)
