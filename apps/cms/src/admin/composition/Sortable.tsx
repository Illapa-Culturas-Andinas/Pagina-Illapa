'use client'

import React, { createContext, useContext, useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { DraggableSortable, DraggableSortableItem } from '@payloadcms/ui'

/** HU-03 (RF-11) · Sortable list of the components of a page, on the sortable
 * elements of Payload (`@dnd-kit` underneath, never a direct dependency).
 * One list is one drop area: a component cannot leave it, and anything rendered
 * outside (the components of a template) is neither draggable nor a target.
 * Dragging only reports the move; the caller changes the draft in memory with
 * the same function the Subir, Bajar and Mover al final buttons use. */

type Context = { instructions: string; disabled: boolean; moved: { current: boolean }; onCancel: (id: string) => void }
const SortableContext = createContext<Context | null>(null)

export function SortableComponents({ ids, disabled, onMove, onPickUp, onCancel, children }: {
  /** Stable identities of the components, in the order shown. */
  ids: string[]
  disabled: boolean
  /** A component was dropped on the place of another one of this list. */
  onMove: (from: number, to: number) => void
  onPickUp: (index: number) => void
  /** Released outside the list or cancelled with Escape: nothing changes. */
  onCancel: (index: number) => void
  children: ReactNode
}) {
  const instructions = useId()
  const container = useRef<HTMLDivElement | null>(null)
  const moved = useRef(false)
  // `@dnd-kit` announces every step in English with internal identifiers and
  // Payload's wrapper cannot translate it. Its live region (a direct child of
  // this container, mounted after the first effect) is silenced; the editor
  // announces pick up, drop and cancellation in its own `aria-live` region.
  useEffect(() => {
    const node = container.current
    if (!node) return
    const silence = () => node.querySelectorAll(':scope > [role="status"][aria-live]').forEach(region => {
      region.removeAttribute('role'); region.setAttribute('aria-live', 'off'); region.setAttribute('aria-hidden', 'true')
    })
    silence()
    const observer = new MutationObserver(silence)
    observer.observe(node, { childList: true })
    return () => observer.disconnect()
  }, [])
  const context: Context = { instructions, disabled: disabled || ids.length < 2, moved, onCancel: id => { const index = ids.indexOf(id); if (index >= 0) onCancel(index) } }
  return <div ref={container} className="component-sortable" data-testid="component-sortable">
    <p id={instructions} hidden>Pulse Espacio para levantar el componente, las flechas arriba y abajo para moverlo y Espacio para soltarlo; Escape cancela. También puede usar los botones Subir, Bajar y Mover al final.</p>
    <SortableContext.Provider value={context}>
      <DraggableSortable ids={ids}
        onDragStart={({ id }) => { moved.current = false; const index = ids.indexOf(String(id)); if (index >= 0) onPickUp(index) }}
        onDragEnd={({ moveFromIndex, moveToIndex }) => { moved.current = true; onMove(moveFromIndex, moveToIndex) }}>
        {children}
      </DraggableSortable>
    </SortableContext.Provider>
  </div>
}

export type SortableCard = {
  /** Stable callback for the `ref` of the card element. */
  attach: (node: HTMLElement | null) => void
  style: CSSProperties
  dragging: boolean
  /** The drag handle: a named button, also operable with the keyboard. */
  handle: ReactNode
}
type ItemProps = {
  id: string
  /** Name of the component, as in its heading: the handle is «Arrastrar …». */
  label: string
  handleRef?: (node: HTMLButtonElement | null) => void
  handleProps?: Record<`data-${string}`, string>
  children: (card: SortableCard) => ReactNode
}
type Sortable = Parameters<React.ComponentProps<typeof DraggableSortableItem>['children']>[0]

export function SortableComponent(props: ItemProps) {
  const context = useContext(SortableContext)
  if (!context) throw new Error('SortableComponent must be rendered inside SortableComponents')
  return <DraggableSortableItem id={props.id} disabled={context.disabled}>
    {sortable => <Item {...props} context={context} sortable={sortable} />}
  </DraggableSortableItem>
}

function Item({ id, label, handleRef, handleProps, children, context, sortable }: ItemProps & { context: Context; sortable: Sortable }) {
  const { attributes, listeners, setNodeRef, transform, transition } = sortable
  const dragging = sortable.isDragging === true
  const latest = useRef(context)
  useEffect(() => { latest.current = context })
  // Payload's wrapper has no cancellation callback: a drag that ends without a
  // move (Escape, or a release outside the list) is reported here.
  const was = useRef(false)
  useEffect(() => {
    if (was.current && !dragging && !latest.current.moved.current) latest.current.onCancel(id)
    was.current = dragging
  }, [dragging, id])
  return <>{children({
    attach: setNodeRef,
    style: { transform: transform || undefined, transition: transition || undefined },
    dragging,
    handle: <button {...attributes} {...(context.disabled ? {} : listeners)} ref={handleRef} {...handleProps} type="button" className="component-card__handle"
      style={undefined} role={undefined} aria-roledescription={undefined} aria-disabled={undefined} disabled={context.disabled}
      aria-label={`Arrastrar ${label}`} aria-describedby={context.instructions} title="Arrastrar para cambiar el orden">
      <span aria-hidden="true">⠿</span>
    </button>,
  })}</>
}
