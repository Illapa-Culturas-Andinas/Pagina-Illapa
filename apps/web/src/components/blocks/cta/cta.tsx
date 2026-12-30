import { Action } from '../../ui/action'
import { Picture } from '../../ui/picture'
import type { Block } from '../types'
import './cta.css'

/** Llamada a la acción: un panel, verde o con foto de fondo, con título y texto a la izquierda y el botón a la derecha. */
export const Cta: Block<'cta'> = ({ data }) => (
  <section className={`cta${data.image ? ' cta--image' : ''}`}>
    {data.image && <Picture image={data.image} sizes="100vw" className="cta__image" />}
    <div className="cta__content wrap">
      <h2>{data.heading}</h2>
      {data.text && <p>{data.text}</p>}
      {data.button && <Action link={data.button} variant="light" arrow />}
    </div>
  </section>
)
