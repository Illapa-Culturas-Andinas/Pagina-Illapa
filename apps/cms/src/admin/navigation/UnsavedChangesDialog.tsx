'use client'

import { useEffect, useRef } from 'react'

/** Decisión accesible ante cambios sin guardar: continuar editando (también con
 * Escape), guardar y continuar (opcional) o descartar y continuar. */
export function UnsavedChangesDialog({ open, busy, onStay, onDiscard, onSave, saveDisabled }: {
  open: boolean; busy: boolean; onStay: () => void; onDiscard: () => void; onSave?: () => void; saveDisabled?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open && dialog.current?.open) dialog.current.close()
  }, [open])
  return <dialog ref={dialog} aria-labelledby="unsaved-title" aria-describedby="unsaved-description" onCancel={event => { event.preventDefault(); onStay() }}>
    <h2 id="unsaved-title">Cambios sin guardar</h2>
    <p id="unsaved-description">{onSave ? 'Puede guardar el borrador, continuar editando o descartar estos cambios.' : 'Puede continuar editando o descartar estos cambios.'}</p>
    <div className="editorial-dialog-actions">
      <button type="button" className="editorial-button" disabled={busy} onClick={onStay}>Continuar editando</button>
      {onSave && <button type="button" className="editorial-button editorial-button--primary" disabled={busy || saveDisabled} onClick={onSave}>Guardar y continuar</button>}
      <button type="button" className="editorial-button" disabled={busy} onClick={onDiscard}>Descartar y continuar</button>
    </div>
  </dialog>
}
