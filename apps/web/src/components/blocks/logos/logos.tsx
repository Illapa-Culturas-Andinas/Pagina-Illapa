import { logoSizes, Picture } from '../../ui/picture'
import type { Block } from '../types'
import './logos.css'

/** Fila de logotipos. Dos filas seguidas (socios y certificaciones) se muestran lado a lado. */
export const Logos: Block<'logos'> = ({ data }) => (
  <section className="section block-logos">
    <div className="wrap">
      {(data.kicker || data.heading) && (
        <h2 className="logos__title">
          {data.kicker} {data.heading}
        </h2>
      )}
      <ul className="logos">
        {data.items.map((item, index) => (
          <li key={index}>
            {item.image ? <Picture image={{ ...item.image, alt: item.name }} sizes={logoSizes} /> : item.name}
          </li>
        ))}
      </ul>
    </div>
  </section>
)
