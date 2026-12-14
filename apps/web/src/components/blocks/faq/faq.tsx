import { Icon } from '../../ui/icon'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './faq.css'

/** Preguntas frecuentes. El `name` común hace que abrir una cierre la anterior, sin JavaScript. */
export const Faq: Block<'faq'> = ({ data, context }) => (
  <Section name="faq" id="faq" title={data} align={alignOf(context)}>
    <div className="faq">
      {data.items.map((item, index) => (
        <details key={index} name={`faq-${data.id}`}>
          <summary>
            {item.question}
            <Icon name="plus" />
          </summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </div>
  </Section>
)
