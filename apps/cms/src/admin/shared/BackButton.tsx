'use client'
import { usePathname } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'

/**
 * Hace que «Atrás» vuelva a la lista. Al abrir una lista, Payload reescribe su dirección antes de que Next escuche
 * el historial: al volver cambia la dirección pero no la pantalla. En ese caso se carga la página de esa dirección.
 */
export function BackButton({ children }: { children?: ReactNode }) {
  const shown = usePathname()
  useEffect(() => {
    const onBack = (event: PopStateEvent) => {
      if (!event.state && window.location.pathname !== shown) window.location.reload()
    }
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [shown])
  return children
}
