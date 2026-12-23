import { RichText } from '../../ui/rich-text'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './rich-text.css'

/** Texto con formato. A todo el ancho se centra (introducciones); en una columna va a la izquierda. */
export const RichTextBlock: Block<'rich-text'> = ({ data, context }) => (
  <Section
    name="rich-text"
    id={context.placement === 'column' && context.details ? 'details' : undefined}
    title={data}
    align={alignOf(context)}
  >
    <RichText nodes={data.body} />
  </Section>
)
