'use client'

import { useCallback, useEffect, useRef } from 'react'
import { useLocationKey } from './NavigationProvider'

/** Evento cancelable que la cabecera emite antes de cambiar el sitio activo. */
export const siteChangeEvent = 'illapa:before-site-change'

export type UnsavedChangesGuardOptions = {
  /** Hay cambios locales no confirmados por el servidor. */
  isDirty: () => boolean
  /** Una escritura está en curso: se bloquea la salida sin ofrecer decisión. */
  isBusy?: () => boolean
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
 * Atrás/adelante: donde el navegador ofrece la Navigation API con recorridos
 * cancelables, el recorrido se cancela antes de cambiar la URL y, si la persona
 * descarta, se repite hacia la misma entrada. En otro caso se intercepta
 * `popstate` en captura (antes que el router), se restaura la dirección
 * anterior y, si la persona descarta, se navega por completo al destino. Nunca
 * se insertan entradas centinela en el historial.
 */
export function useUnsavedChangesGuard(options: UnsavedChangesGuardOptions) {
  const latest = useRef(options)
  useEffect(() => { latest.current = options })
  const bypass = useRef(false)
  const location = useLocationKey()
  const current = useRef('')
  useEffect(() => { current.current = window.location.href }, [location])

  const request = useCallback((action: () => void) => {
    if (latest.current.isBusy?.()) return
    if (!bypass.current && latest.current.isDirty()) latest.current.onBlocked(action)
    else action()
  }, [])

  useEffect(() => {
    const busy = () => Boolean(latest.current.isBusy?.())
    const blocked = () => !bypass.current && (latest.current.isDirty() || busy())
    const leave = (go: () => void) => { bypass.current = true; go() }
    const ask = (proceed: () => void) => { if (!busy()) latest.current.onBlocked(proceed) }

    const unload = (event: BeforeUnloadEvent) => {
      if (blocked()) { event.preventDefault(); event.returnValue = '' }
    }
    const site = (event: Event) => { if (blocked()) event.preventDefault() }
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
        void navigation?.traverseTo(key).finished.catch(() => {}).finally(() => { bypass.current = false })
      }))
    }
    const pop = (event: PopStateEvent) => {
      if (!blocked()) return
      // Recorrido no cancelable: se impide que el router muestre otra vista y se
      // restaura la dirección del formulario; descartar navega por completo.
      event.stopImmediatePropagation()
      const target = window.location.href
      window.history.pushState(window.history.state, '', current.current)
      ask(() => leave(() => window.location.assign(target)))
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
