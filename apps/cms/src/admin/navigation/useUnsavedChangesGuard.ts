'use client'

import { useCallback, useEffect, useRef } from 'react'
import { isUnloadAllowed, reportLeaveDecision, siteChangeEvent, type LeaveDecision } from './leaveDecision'
import { sharedHistoryModel } from './historyModel'

export { siteChangeEvent } from './leaveDecision'

export type UnsavedChangesGuardOptions = {
  /** Hay cambios locales no confirmados por el servidor. */
  isDirty: () => boolean
  /** Una escritura está en curso: se bloquea la salida sin ofrecer decisión. */
  isBusy?: () => boolean
  /** Huella de los cambios locales actuales (vincula el consentimiento de descarte). */
  token?: () => string
  /** Muestra la decisión (continuar, guardar o descartar); `proceed` completa la salida. */
  onBlocked: (proceed: () => void) => void
}

type TraverseEvent = Event & { navigationType: string; cancelable: boolean; destination: { key: string } }
type NavigationLike = EventTarget & { traverseTo: (key: string) => { finished: Promise<unknown> } }

/**
 * TER-43 · Guardia reutilizable de cambios sin guardar (espacio editorial y
 * plantillas). Cubre enlaces del panel (sidebar, breadcrumbs, regreso
 * contextual), atrás y adelante del navegador, recarga o cierre y cambio de
 * sitio activo.
 *
 * Estado: CLEAN (sin trabajo local), DIRTY (cambios sin guardar: decisión
 * explícita) o BUSY (escritura en curso: la salida se bloquea y no se ofrece
 * confirmar). El mismo estado responde a la consulta de cambio de sitio.
 *
 * Atrás/adelante: donde el navegador ofrece la Navigation API con recorridos
 * cancelables, el recorrido se cancela antes de cambiar la URL y, si la persona
 * descarta, se repite hacia la misma entrada. En otro caso `popstate` no es
 * cancelable y el navegador ya recorrió la entrada: se intercepta en captura
 * (antes que el router), se vuelve a la entrada del formulario con
 * `history.go` y, si la persona descarta o guarda, se repite el mismo
 * recorrido. No hay `pushState` ni entradas centinela, de modo que nunca se
 * descartan entradas posteriores. El desplazamiento se deduce de un modelo de
 * las entradas visitadas (`historyModel.ts`).
 */
export function useUnsavedChangesGuard(options: UnsavedChangesGuardOptions) {
  const latest = useRef(options)
  useEffect(() => { latest.current = options })
  const bypass = useRef(false)

  const request = useCallback((action: () => void) => {
    if (latest.current.isBusy?.()) return
    if (!bypass.current && latest.current.isDirty()) latest.current.onBlocked(action)
    else action()
  }, [])

  useEffect(() => {
    const busy = () => Boolean(latest.current.isBusy?.())
    const decision = (): LeaveDecision => bypass.current ? 'CLEAN' : busy() ? 'BUSY' : latest.current.isDirty() ? 'DIRTY' : 'CLEAN'
    const blocked = () => decision() !== 'CLEAN'
    const leave = (go: () => void) => { bypass.current = true; go() }
    const ask = (proceed: () => void) => { if (!busy()) latest.current.onBlocked(proceed) }

    const unload = (event: BeforeUnloadEvent) => {
      if (!isUnloadAllowed() && blocked()) { event.preventDefault(); event.returnValue = '' }
    }
    const site = (event: Event) => reportLeaveDecision(event, decision(), latest.current.token?.())
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target && anchor.target !== '_self' || anchor.hasAttribute('download')) return
      const target = new URL(anchor.href, window.location.href)
      // Otro origen descarga la página: lo cubre `beforeunload`. Un ancla interna no sale de la vista.
      if (target.origin !== window.location.origin || target.href === window.location.href) return
      if (target.pathname === window.location.pathname && target.search === window.location.search && target.hash) return
      if (!blocked()) return
      event.preventDefault(); event.stopImmediatePropagation()
      ask(() => leave(() => window.location.assign(target.href)))
    }
    const navigation = (window as unknown as { navigation?: NavigationLike }).navigation
    const navigate = (event: Event) => {
      const traverse = event as TraverseEvent
      if (traverse.navigationType !== 'traverse' || !traverse.cancelable || !blocked()) return
      event.preventDefault()
      const key = traverse.destination.key
      ask(() => leave(() => {
        // `finished` puede resolverse antes que `popstate`: el recorrido autorizado
        // se consume en `popstate`; sólo un recorrido fallido libera el permiso aquí.
        void navigation?.traverseTo(key).finished.catch(() => { bypass.current = false })
      }))
    }

    // Respaldo sin recorridos cancelables: modelo de las entradas visitadas.
    const model = sharedHistoryModel()
    let restoring = false
    const pop = (event: PopStateEvent) => {
      // Retorno propio a la entrada del formulario: el router ya está en ella.
      if (restoring) { restoring = false; event.stopImmediatePropagation(); return }
      // Recorrido autorizado (o ya decidido): sigue su curso hacia el router.
      if (bypass.current) { bypass.current = false; return }
      if (!blocked()) return
      // Recorrido no cancelable: el router no debe mostrar otra vista. El modelo
      // ya registró el recorrido; se vuelve a la entrada del formulario con
      // `history.go` (sin pushState, sin descartar entradas posteriores).
      event.stopImmediatePropagation()
      const delta = model.index - model.previous
      if (delta === 0) return
      restoring = true; window.history.go(-delta)
      // Descartar o guardar repiten el mismo recorrido; continuar editando no hace nada más.
      if (!busy()) ask(() => leave(() => window.history.go(delta)))
    }
    window.addEventListener('beforeunload', unload)
    window.addEventListener(siteChangeEvent, site)
    document.addEventListener('click', click, true)
    navigation?.addEventListener('navigate', navigate)
    window.addEventListener('popstate', pop, true)
    return () => {
      window.removeEventListener('beforeunload', unload)
      window.removeEventListener(siteChangeEvent, site)
      document.removeEventListener('click', click, true)
      navigation?.removeEventListener('navigate', navigate)
      window.removeEventListener('popstate', pop, true)
    }
  }, [])

  return { request }
}
