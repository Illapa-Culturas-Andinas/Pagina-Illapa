import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Preguntas frecuentes. Cada página tiene las suyas. */
export const faq = define<'faq'>({
  label: l('Preguntas frecuentes', 'FAQ', 'Perguntas frequentes'),
  fields: [
    title,
    rows(
      'items',
      l('Preguntas', 'Questions', 'Perguntas'),
      l('Pregunta', 'Question', 'Pergunta'),
      [
        text('question', l('Pregunta', 'Question', 'Pergunta'), { required: true }),
        longText('answer', l('Respuesta', 'Answer', 'Resposta'), { required: true }),
      ],
      30,
    ),
  ],
  project: block => {
    const items = read.list(block.items).flatMap(item => {
      const question = read.str(item.question)
      const answer = read.str(item.answer)
      return question && answer ? [{ question, answer }] : []
    })
    return items.length ? { ...read.titled(block), items } : null
  },
})
