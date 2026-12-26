import { Icon } from '../../ui/icon'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './faq.css'

/**
 * Preguntas frecuentes; la primera llega abierta. El `name` común hace que abrir una cierre la
 * anterior, sin JavaScript.
 */
export const Faq: Block<'faq'> = ({ data, context }) => (
  <Section name="faq" id="faq" title={data} align={alignOf(context)}>
    <div className="faq">
      {data.items.map((item, index) => (
        <details key={index} name={`faq-${data.id}`} open={index === 0}>
          <summary>
            {item.question}
            <span className="faq__toggle">
              <Icon name="plus" />
            </span>
          </summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </div>
  </Section>
)
