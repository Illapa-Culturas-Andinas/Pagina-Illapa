import { Action } from '../../ui/action'
import { Picture } from '../../ui/picture'
import type { Block } from '../types'
import './cta.css'

/** Llamada a la acción: una franja con título, texto y un botón, sobre una imagen si la tiene. */
export const Cta: Block<'cta'> = ({ data }) => (
  <section className={`cta${data.image ? ' cta--image' : ''}`}>
    {data.image && <Picture image={data.image} className="cta__image" />}
    <div className="cta__content wrap">
      <h2>{data.heading}</h2>
      {data.text && <p>{data.text}</p>}
      {data.button && <Action link={data.button} className="button--upper" />}
    </div>
  </section>
)
