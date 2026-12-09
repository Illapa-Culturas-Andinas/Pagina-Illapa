/**
 * Decisión tipada y única sobre abandonar el documento actual.
 *
 * - CLEAN: no hay trabajo local; la salida está permitida.
 * - DIRTY: hay cambios sin guardar; la salida exige una decisión explícita.
 * - BUSY: una escritura está en curso; la salida (navegación interna o cambio
 *   de sitio) queda bloqueada hasta que concluya y no ofrece confirmación.
 *
 * Los espacios de trabajo informan su estado mediante `useUnsavedChangesGuard`;
 * quien necesite saber si puede salir (el sitio activo) formula la consulta con
 * `leaveDecision()`. Si hay varios formularios montados prevalece el más grave.
 */
export type LeaveDecision = 'CLEAN' | 'DIRTY' | 'BUSY'

/** Evento de consulta (no cancelable) que los espacios de trabajo responden. */
export const siteChangeEvent = 'illapa:before-site-change'

type Probe = { report: (decision: LeaveDecision, token?: string) => void }
const severity: Record<LeaveDecision, number> = { CLEAN: 0, DIRTY: 1, BUSY: 2 }

export function worst(left: LeaveDecision, right: LeaveDecision): LeaveDecision {
  return severity[right] > severity[left] ? right : left
}

/** Estado de salida con una huella de los cambios locales: el consentimiento de
 * descarte se vincula a esa huella, no a un booleano. */
export type LeaveState = { decision: LeaveDecision; token: string }

/** Consulta síncrona al conjunto de guardias montados. */
export function leaveState(): LeaveState {
  let decision: LeaveDecision = 'CLEAN'
  const tokens: string[] = []
  const detail: Probe = { report: (next, token) => { decision = worst(decision, next); if (token !== undefined) tokens.push(token) } }
  window.dispatchEvent(new CustomEvent<Probe>(siteChangeEvent, { detail }))
  return { decision, token: tokens.join('') }
}
export function leaveDecision(): LeaveDecision { return leaveState().decision }

/** Respuesta de un guardia a la consulta. */
export function reportLeaveDecision(event: Event, decision: LeaveDecision, token?: string) {
  ;(event as CustomEvent<Probe>).detail?.report(decision, token)
}

export const busyMessage = 'Hay un guardado en curso. Espere a que termine antes de cambiar de sitio o salir de este formulario.'
export const discardPrompt = 'Hay cambios sin guardar en el formulario. Si cambia de sitio se descartarán. ¿Desea cambiar de sitio igualmente?'

let unloadAllowed = false
/** The person already decided (or nothing was at risk): our own reload must not raise the native prompt. */
export function allowUnload() { unloadAllowed = true }
export function isUnloadAllowed() { return unloadAllowed }
