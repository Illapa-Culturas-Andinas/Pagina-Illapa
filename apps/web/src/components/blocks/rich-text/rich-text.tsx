import { RichText } from '../../ui/rich-text'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import { TourRoute } from '../tour-facts/tour-route'
import './rich-text.css'

/** Texto con formato. A todo el ancho se centra (introducciones); en una columna va a la izquierda. */
export const RichTextBlock: Block<'rich-text'> = ({ data, context }) => (
  <Section
    name="rich-text"
    id={context.placement === 'column' && context.details ? 'details' : undefined}
    title={data}
    align={alignOf(context)}
  >
    {data.id === context.page.overview && context.page.facts?.route && (
      <TourRoute route={context.page.facts.route} text={context.text} />
    )}
    <RichText nodes={data.body} anchors={context.page.kind === 'article'} />
  </Section>
)
