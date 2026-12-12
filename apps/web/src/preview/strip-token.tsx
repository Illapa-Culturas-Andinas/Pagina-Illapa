'use client'

import { useEffect } from 'react'

/** HU-04: el token ya se usó en el servidor; se quita de la barra de direcciones
 * para que no quede en el historial ni se copie con la URL. */
export function StripPreviewToken() {
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname)
  }, [])
  return null
}
