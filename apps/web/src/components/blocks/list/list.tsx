import { Icon } from '../../ui/icon'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './list.css'

/** Lista corta en forma de etiquetas (lugares que se visitan, qué llevar…). */
export const List: Block<'list'> = ({ data, context }) => (
  <Section name="list" title={data} align={alignOf(context)}>
    <ul className="pills">
      {data.items.map((item, index) => (
        <li key={index}>
          <Icon name="check" />
          {item}
        </li>
      ))}
    </ul>
  </Section>
)
