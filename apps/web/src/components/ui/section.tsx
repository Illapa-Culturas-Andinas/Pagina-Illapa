import type { ReactNode } from 'react'
import type { Titled } from '../../../../../packages/contracts/content.ts'

/** Título de sección en dos líneas: entradilla ligera y título destacado. */
export function SectionTitle({ kicker, heading, align = 'center' }: Titled & { align?: 'center' | 'start' }) {
  if (!kicker && !heading) return null
  return (
    <h2 className={`section-title${align === 'start' ? ' section-title--start' : ''}`}>
      {kicker && <span className="section-title__kicker">{kicker} </span>}
      {heading}
    </h2>
  )
}

/**
 * Envoltorio común de un componente de página: ancla, contenedor, título e introducción.
 * `align="start"` es para las columnas de contenido (tour, artículo), donde todo va a la izquierda.
 */
export function Section({
  id,
  name,
  title,
  lead,
  align = 'center',
  surface = false,
  children,
}: {
  id?: string
  name: string
  title?: Titled
  lead?: string
  align?: 'center' | 'start'
  surface?: boolean
  children: ReactNode
}) {
  return (
    <section id={id} className={`section block-${name}${surface ? ' section--surface' : ''}`}>
      <div className="wrap">
        {title && <SectionTitle {...title} align={align} />}
        {lead && <p className="section-lead">{lead}</p>}
        {children}
      </div>
    </section>
  )
}
