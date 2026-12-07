'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'

type RecordTitle = { location: string; title: string }
type Context = { record: RecordTitle | null; setRecord: Dispatch<SetStateAction<RecordTitle | null>> }
const NavigationContext = createContext<Context | null>(null)

/** TER-43: las vistas aportan el título del registro abierto a los breadcrumbs.
 * El título queda ligado a la dirección exacta para no mostrar uno obsoleto. */
export function NavigationProvider({ children }: { children: ReactNode }) {
  const [record, setRecord] = useState<RecordTitle | null>(null)
  const value = useMemo(() => ({ record, setRecord }), [record])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}

/** Dirección actual del panel (ruta y consulta) como clave estable. */
export function useLocationKey() {
  const pathname = usePathname()
  const params = useSearchParams()
  const search = params.toString()
  return pathname + (search ? '?' + search : '')
}

export function useNavigationRecord() {
  return useContext(NavigationContext)?.record ?? null
}

/** Publica el título del registro abierto mientras la vista lo muestra. */
export function useRecordTitle(title: string | null | undefined) {
  const setRecord = useContext(NavigationContext)?.setRecord
  const location = useLocationKey()
  useEffect(() => {
    const text = title?.trim()
    if (!setRecord || !text) return
    const value = { location, title: text }
    setRecord(value)
    return () => setRecord(current => current === value ? null : current)
  }, [location, setRecord, title])
}
