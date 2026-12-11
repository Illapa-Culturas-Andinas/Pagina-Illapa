import type React from 'react'

/** Same-origin JSON request of the editorial panel. The server message of a
 * refused operation is shown as is; nothing here authorizes anything. */
export async function request<T = any>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const response = await fetch(url, { signal, credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.errors?.[0]?.message ?? 'No se pudo completar la operación.')
  return data as T
}

/** Client navigation inside the panel: a native history entry that Next.js
 * synchronizes with `useSearchParams` (TER-43, no second router). Modified
 * clicks keep their native behaviour (new tab, new window). */
export function followLink(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  window.history.pushState(null, '', event.currentTarget.getAttribute('href') ?? '')
}

export const editorialStateLabels: Record<string, string> = {
  draft: 'Borrador', 'in-review': 'En revisión', approved: 'Aprobada', rejected: 'Rechazada', published: 'Publicada',
}

/** Working state of a resource and, separately, whether a published version
 * stays in force (a published page with a later draft shows both). */
export function stateSummary(state: string, published: boolean): { working: string; published: string | null } {
  const working = editorialStateLabels[state] ?? state
  if (state === 'published') return { working, published: null }
  return { working, published: published ? 'Publicada: sigue vigente la versión anterior' : null }
}

export const formatDate = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })
}

/** HU-05 (RF-16, RF-17): una decisión editorial del historial: cuándo, qué
 * (con el modo de publicación), quién y sobre qué versión. El servidor envía el
 * correo de la cuenta; si ya no existe, queda su identificador. */
export function decisionSummary(event: Record<string, unknown>): string {
  const decision = event.publication_mode === 'direct' ? 'Publicación directa' : event.publication_mode === 'reviewed' ? 'Publicación revisada' : String(event.action)
  const actor = typeof event.actor_email === 'string' && event.actor_email ? event.actor_email : `usuario #${String(event.actor_id)}`
  const slug = event.next_slug ? ` · Slug: ${String(event.previous_slug ?? '—')} → ${String(event.next_slug)}` : ''
  return `${formatDate(String(event.occurred_at))}: ${decision} · ${actor} · versión ${String(event.version_id)}${slug}`
}
