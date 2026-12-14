import { Icon } from '../../ui/icon'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './stats.css'

/** Cifras destacadas en tarjetas, cada una con su icono. */
export const Stats: Block<'stats'> = ({ data, context }) => (
  <Section name="stats" title={data} align={alignOf(context)}>
    <dl className="stats">
      {data.items.map((item, index) => (
        <div key={index} className="stats__item">
          {item.icon && <Icon name={item.icon} className="stats__icon" />}
          <dt>{item.label}</dt>
          <dd className="stats__value">{item.value}</dd>
          {item.text && <dd className="stats__text">{item.text}</dd>}
        </div>
      ))}
    </dl>
  </Section>
)
