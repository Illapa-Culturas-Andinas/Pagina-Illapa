import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './data-list.css'

/** Datos libres que el editor define en el panel: cada uno con su etiqueta. */
export const DataList: Block<'data-list'> = ({ data, context }) => (
  <Section name="data-list" title={data} align={alignOf(context)}>
    <dl className="data-list">
      {data.items.map((item, index) => (
        <div key={index}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  </Section>
)
