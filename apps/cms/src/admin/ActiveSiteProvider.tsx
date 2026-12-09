'use client'

import { useAuth } from '@payloadcms/ui'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { listingAfterSiteChange } from './navigation/tree'
import { allowUnload, busyMessage, discardPrompt, leaveDecision, leaveState } from './navigation/leaveDecision'

export type Site = { siteId: string; name: string; market: string; primaryLocale: string; status: string; roles: string[] }
type Selection = { actor: string; active: string | null; sites: Site[] }
type StaleCause = 'other-tab' | 'in-flight' | null
type Context = { state: Selection | null; busy: boolean; error: string; notice: string; stale: boolean; staleCause: StaleCause; retry: () => void; select: (siteId: string) => void; refresh: () => void }
const ActiveSiteContext = createContext<Context | null>(null)
const channelName = 'illapa-active-site'

/** Salida del documento actual según CLEAN / DIRTY / BUSY (ver leaveDecision).
 * BUSY nunca se confirma: la escritura debe concluir primero. DIRTY exige una
 * decisión explícita sólo cuando la persona inició la acción (`confirm`). */
type Gate = 'allow' | 'busy' | 'declined'
function gate(confirm: boolean): Gate {
  const decision = leaveDecision()
  if (decision === 'BUSY') return 'busy'
  if (decision === 'DIRTY') return confirm && window.confirm(discardPrompt) ? 'allow' : 'declined'
  return 'allow'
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
  const [notice, setNotice] = useState('')
  return <AuthenticatedSiteProvider key={`${actor ?? 'anonymous'}:${attempt}`} actor={actor} notice={notice} announce={setNotice} retry={() => {
    const verdict = gate(true)
    if (verdict === 'busy') setNotice(busyMessage)
    else if (verdict === 'allow') { setNotice(''); setAttempt(value => value + 1) }
  }}>{children}</AuthenticatedSiteProvider>
}

function AuthenticatedSiteProvider({ actor, notice, announce, retry, children }: { actor: string | null; notice: string; announce: (text: string) => void; retry: () => void; children: ReactNode }) {
  const [state, setState] = useState<Selection | null>(null)
  const [busy, setBusy] = useState(Boolean(actor))
  const [error, setError] = useState('')
  const [staleCause, setStaleCause] = useState<StaleCause>(null)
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
      allowUnload() // reload() is only reached once the discard was authorised (or nothing was at risk)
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
      setBusy(true); setError(''); announce('')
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
    /** Único punto de reconciliación del sitio activo. Si abandonar el documento
     * no es seguro (DIRTY sin decisión, o BUSY), se conserva el formulario, el
     * contexto queda marcado como desactualizado y no se recarga en silencio.
     * La decisión se vuelve a evaluar aquí, después de las operaciones asíncronas. */
    const reconcile = (next: Selection, cause: Exclude<StaleCause, null>, consent: string | null = null): boolean => {
      const { decision, token } = leaveState()
      // A discard is authorised for the exact changes the person was asked about, not for later edits.
      if (decision === 'CLEAN' || decision === 'DIRTY' && consent !== null && consent === token) { update(next); reload(); return true }
      setStaleCause(cause)
      announce(decision === 'BUSY' ? 'El sitio activo cambió mientras había un guardado en curso. Espere a que termine; el formulario conserva el sitio anterior y no se guardará contra el sitio nuevo.'
        : decision === 'DIRTY' && consent !== null ? 'El sitio activo cambió, pero el formulario recibió cambios después de su confirmación. Se conservan; actualice el contexto para decidir de nuevo.' : '')
      return false
    }
    const check = async () => {
      const next = await call()
      if (current && current.active !== next.active) reconcile(next, 'other-tab')
      else update(next)
    }
    actions.current = {
      select: siteId => {
        if (!current || pending || reloading) return
        // The consent is bound to the exact local changes the person was asked about.
        const asked = leaveState()
        const verdict = gate(true)
        if (verdict === 'busy') { announce(busyMessage); return }
        if (verdict === 'declined') return
        const consent = asked.decision === 'DIRTY' ? asked.token : null
        announce('')
        run(() => locked(async () => {
          // The Web Lock may have been waited on: the decision made at click time is stale.
          const now = leaveState()
          if (now.decision === 'BUSY') { announce(busyMessage); return }
          if (now.decision === 'DIRTY' && now.token !== consent) { announce('Hay cambios sin guardar en el formulario que no se habían confirmado. No se cambió de sitio; vuelva a intentarlo para decidir.'); return }
          const next = await call({ siteId })
          notify(); reconcile(next, 'in-flight', consent)
        }))
      },
      refresh: () => {
        const verdict = gate(true)
        if (verdict === 'busy') announce(busyMessage)
        else if (verdict === 'allow') reload()
      },
    }
    run(async () => {
      const initial = await call()
      update(initial)
      if (initial.active || !initial.sites.length || !navigator.locks) return
      await locked(async () => {
        const latest = await call()
        // Otra pestaña eligió sitio mientras esperábamos el Web Lock.
        if (latest.active || !latest.sites.length) {
          if (latest.active !== initial.active) reconcile(latest, 'other-tab')
          else update(latest)
          return
        }
        if (leaveDecision() !== 'CLEAN') return
        const selected = await call({ siteId: latest.sites[0].siteId, onlyIfUnset: true })
        notify(); reconcile(selected, 'in-flight')
      })
    })
    const onFocus = () => run(check)
    window.addEventListener('focus', onFocus)
    if (channel) channel.onmessage = onFocus
    return () => {
      controller.abort(); channel?.close(); window.removeEventListener('focus', onFocus)
      actions.current = { select: () => {}, refresh: () => {} }
    }
  }, [actor, announce])

  return <ActiveSiteContext.Provider value={{ state, busy, error, notice, stale: staleCause !== null, staleCause, retry,
    select: siteId => actions.current.select(siteId), refresh: () => actions.current.refresh() }}>{children}</ActiveSiteContext.Provider>
}

export function useActiveSite() {
  const context = useContext(ActiveSiteContext)
  if (!context) throw new Error('ActiveSiteProvider is required')
  return context
}
