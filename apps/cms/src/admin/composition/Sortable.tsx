'use client'

import React, { createContext, useContext, useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { DraggableSortable, DraggableSortableItem } from '@payloadcms/ui'
import { dropOn } from '../../editorial/composition/reorder'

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
  /** A component of this list was released over a component of the same list:
   * the place of that one, or its own (`from === to`, nothing changes). A release
   * outside every component is a cancellation (`onCancel`). */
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
  // Risk: this relies on the internal markup of `@dnd-kit` and Payload 3.93 (the
  // region is rendered in place, not portalled, with `role="status"`). If an
  // update moves or renames it, the English announcements come back; nothing
  // else breaks. `test/panel/reorder.spec.ts` asserts the silenced region in both
  // editors and fails if it is no longer found where this code expects it.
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
        onDragEnd={({ moveFromIndex, moveToIndex }) => {
          // Defensive: if Payload ever reported -1 (a target that is not one of
          // `ids`), nothing moves and `moved` stays false, so the item reports a
          // cancellation. Today a release outside every component gives no `over`
          // and Payload does not call `onDragEnd` at all.
          const drop = dropOn(moveFromIndex, moveToIndex)
          if (!drop) return
          moved.current = true
          onMove(drop.from, drop.to)
        }}>
        {children}
      </DraggableSortable>
    </SortableContext.Provider>
  </div>
}

/** After a keyboard drop `@dnd-kit` restores the focus on the next frame, to
 * the first focusable element of the card, when the move took it from the
 * handle (React moves or remounts the card). The handle of the moved component
 * takes it back afterwards. Returns the cleanup for an effect. */
export function focusHandleAfterDrop(find: () => HTMLElement | null | undefined): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const frame = requestAnimationFrame(() => { timer = setTimeout(() => find()?.focus({ preventScroll: true })) })
  return () => { cancelAnimationFrame(frame); clearTimeout(timer) }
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
      aria-label={`Arrastrar ${label}`} aria-describedby={context.instructions} title="Arrastrar para cambiar el orden"
      onKeyDown={context.disabled ? undefined : event => {
        // While a component is lifted, the arrows only move it. When the move needs
        // the page to scroll, `@dnd-kit` starts a smooth scroll but leaves the default
        // action of the key in place: the browser's own 40 px arrow scroll then cancels
        // that scroll and the component stops halfway, without changing place.
        if (dragging && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) event.preventDefault()
        ;(listeners?.onKeyDown as ((event: React.KeyboardEvent) => void) | undefined)?.(event)
      }}>
      <span aria-hidden="true">⠿</span>
    </button>,
  })}</>
}
