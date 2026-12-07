'use client'

import { useAuth } from '@payloadcms/ui'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { listingAfterSiteChange } from './navigation/tree'
import { siteChangeEvent } from './navigation/useUnsavedChangesGuard'

export type Site = { siteId: string; name: string; market: string; primaryLocale: string; status: string; roles: string[] }
type Selection = { actor: string; active: string | null; sites: Site[] }
type Context = { state: Selection | null; busy: boolean; error: string; stale: boolean; retry: () => void; select: (siteId: string) => void; refresh: () => void }
const ActiveSiteContext = createContext<Context | null>(null)
const channelName = 'illapa-active-site'

function mayLeave(confirm: boolean) {
  const clean = window.dispatchEvent(new Event(siteChangeEvent, { cancelable: true }))
  return clean || confirm && window.confirm('Hay cambios sin guardar en el formulario. Si cambia de sitio se descartarán. ¿Desea cambiar de sitio igualmente?')
}

/** One owner for every header instance, scoped to the authenticated identity.
 * Cleanup aborts requests and closes the channel. The HttpOnly cookie remains
 * a browser preference, not a user database row. Web Locks serialize selections
 * across tabs; each holder reads the current cookie before bootstrap. Without
 * Web Locks, bootstrap leaves selection to the user. */
export function ActiveSiteProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const actor = user ? `${user.id}` : null
  const [attempt, setAttempt] = useState(0)
  return <AuthenticatedSiteProvider key={`${actor ?? 'anonymous'}:${attempt}`} actor={actor} retry={() => {
    if (mayLeave(true)) setAttempt(value => value + 1)
  }}>{children}</AuthenticatedSiteProvider>
}

function AuthenticatedSiteProvider({ actor, retry, children }: { actor: string | null; retry: () => void; children: ReactNode }) {
  const [state, setState] = useState<Selection | null>(null)
  const [busy, setBusy] = useState(Boolean(actor))
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const actions = useRef<{ select: (site: string) => void; refresh: () => void }>({ select: () => {}, refresh: () => {} })

  useEffect(() => {
    if (!actor) { actions.current = { select: () => {}, refresh: () => {} }; return }
    const controller = new AbortController()
    const { signal } = controller
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName)
    let current: Selection | null = null
    let pending: Promise<void> | null = null
    let queued: (() => Promise<void>) | null = null
    let reloading = false
    const update = (next: Selection) => { current = next; setState(next) }
    // TER-43: a record or creation view of a site-scoped module belongs to the
    // former site; the new context opens that module's listing instead.
    const reload = () => {
      if (reloading || signal.aborted) return
      reloading = true
      const target = listingAfterSiteChange(new URL(window.location.href))
      if (target === window.location.pathname + window.location.search) window.location.reload()
      else window.location.assign(target)
    }
    const call = async (body?: object): Promise<Selection> => {
      const response = await fetch('/api/editorial/active-site', { method: body ? 'POST' : 'GET', signal,
        credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, expectedActor: actor }) : undefined })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result?.errors?.[0]?.message ?? 'No se pudo cargar el sitio activo.')
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      if (result.actor !== actor) throw new Error('La sesión cambió. Actualice el panel para continuar.')
      return result
    }
    const locked = async <T,>(work: () => Promise<T>): Promise<T> => navigator.locks
      ? await navigator.locks.request(channelName, { signal }, work) : await work()
    const run = (work: () => Promise<void>) => {
      if (signal.aborted || reloading) return
      if (pending) { queued = work; return }
      setBusy(true); setError('')
      pending = work().catch(reason => { if (!signal.aborted) setError((reason as Error).message) })
        .finally(() => {
          pending = null
          if (!signal.aborted && !reloading) {
            setBusy(false)
            const next = queued; queued = null
            if (next) run(next)
          }
        })
    }
    const notify = () => channel?.postMessage({ changed: true })
    const check = async () => {
      const next = await call()
      if (current && current.active !== next.active) {
        // Preserve a dirty form if another tab changes the shared cookie.
        // Server-side scope rejects writes against its former site.
        setStale(true)
        if (mayLeave(false)) reload()
      } else update(next)
    }
    actions.current = {
      select: siteId => {
        if (!current || pending || reloading || !mayLeave(true)) return
        run(() => locked(async () => {
          const next = await call({ siteId })
          update(next); notify(); reload()
        }))
      },
      refresh: () => { if (mayLeave(true)) reload() },
    }
    run(async () => {
      const initial = await call()
      update(initial)
      if (initial.active || !initial.sites.length || !navigator.locks) return
      await locked(async () => {
        const latest = await call()
        if (latest.active || !latest.sites.length) {
          update(latest)
          if (latest.active !== initial.active) reload()
          return
        }
        if (!mayLeave(false)) return
        const selected = await call({ siteId: latest.sites[0].siteId, onlyIfUnset: true })
        update(selected); notify(); reload()
      })
    })
    const onFocus = () => run(check)
    window.addEventListener('focus', onFocus)
    if (channel) channel.onmessage = onFocus
    return () => {
      controller.abort(); channel?.close(); window.removeEventListener('focus', onFocus)
      actions.current = { select: () => {}, refresh: () => {} }
    }
  }, [actor])

  return <ActiveSiteContext.Provider value={{ state, busy, error, stale, retry,
    select: siteId => actions.current.select(siteId), refresh: () => actions.current.refresh() }}>{children}</ActiveSiteContext.Provider>
}

export function useActiveSite() {
  const context = useContext(ActiveSiteContext)
  if (!context) throw new Error('ActiveSiteProvider is required')
  return context
}
