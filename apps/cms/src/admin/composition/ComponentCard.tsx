'use client'

import React, { forwardRef, useId, type ReactNode } from 'react'

export type ComponentOrigin = 'local' | 'template'
export type ComponentVisibility = 'visible' | 'hidden' | 'empty' | 'conflict'

const visibilityLabel: Record<ComponentVisibility, string> = {
  visible: 'Visible', hidden: 'Oculto en esta página', empty: 'Sin contenido (no se publica)', conflict: 'Conflicto (no se publica)',
}

/** One component of a page composition, as the editor sees it: position, type,
 * name, origin (local or inherited from the linked template), visibility and
 * restrictions in a summary; its data and actions in a body that can be
 * collapsed without losing anything. Presentation only: the server validates
 * the revision and the public read applies order and visibility. */
export const ComponentCard = forwardRef<HTMLFieldSetElement, {
  heading: string
  typeLabel: string
  name: string | null
  position: string
  origin: ComponentOrigin
  originDetail?: string
  visibility: ComponentVisibility
  restrictions?: string[]
  expanded: boolean
  onToggle: () => void
  instanceId?: string
  slotId?: string
  actions?: ReactNode
  children?: ReactNode
  describedBy?: string
  legendId?: string
  className?: string
}>(function ComponentCard({ heading, legendId, typeLabel, name, position, origin, originDetail, visibility, restrictions = [], expanded, onToggle,
  instanceId, slotId, actions, children, describedBy, className }, ref) {
  const bodyId = useId()
  return <fieldset ref={ref} tabIndex={-1} className={['component-card', className].filter(Boolean).join(' ')} data-testid="component-card"
    data-origin={origin} data-visibility={visibility} data-instance-id={instanceId ?? ''} data-slot-id={slotId} aria-describedby={describedBy}>
    <legend id={legendId}>{heading}</legend>
    <div className="component-card__summary">
      <button type="button" className="component-card__toggle" aria-expanded={expanded} aria-controls={bodyId}
        aria-label={`${expanded ? 'Contraer' : 'Expandir'} ${heading}`} onClick={onToggle}>{expanded ? '▾' : '▸'}</button>
      <p className="component-card__facts">
        <span>Posición {position}</span>
        <span>Tipo: {typeLabel}</span>
        <span>Nombre: {name ?? 'sin nombre'}</span>
        <span>{origin === 'template' ? `Heredado de la plantilla${originDetail ? ` «${originDetail}»` : ''}` : 'Local de esta página'}</span>
        <span>{visibilityLabel[visibility]}</span>
      </p>
      {restrictions.length > 0 && <ul className="component-card__restrictions" aria-label={`Restricciones de ${heading}`}>
        {restrictions.map(item => <li key={item}>{item}</li>)}
      </ul>}
    </div>
    <div id={bodyId} className="component-card__body" hidden={!expanded}>{children}</div>
    {actions}
  </fieldset>
})
