'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export type ConfirmText = Record<'remove' | 'removeConfirm' | 'yes' | 'no' | 'removeFailed', string>

/**
 * Botón que quita algo de la API, con confirmación en dos pasos (sin ventanas del navegador).
 * `action` devuelve el estado de la respuesta; 404 vale como hecho: otra persona lo quitó mientras tanto.
 */
export function ConfirmButton({ action, text }: { action: () => Promise<number>; text: ConfirmText }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'confirm' | 'busy' | 'error'>('idle')
  async function run() {
    setState('busy')
    const status = await action().catch(() => 0)
    if (status === 204 || status === 404) return router.refresh()
    setState('error')
  }
  if (state === 'idle')
    return (
      <button type="button" className="cms-inquiries__remove" onClick={() => setState('confirm')}>
        {text.remove}
      </button>
    )
  return (
    <span className="cms-inquiries__confirm" role="group" aria-label={text.removeConfirm}>
      {state === 'error' ? text.removeFailed : text.removeConfirm}
      <button type="button" disabled={state === 'busy'} onClick={() => void run()}>
        {text.yes}
      </button>
      <button type="button" disabled={state === 'busy'} onClick={() => setState('idle')}>
        {text.no}
      </button>
    </span>
  )
}
