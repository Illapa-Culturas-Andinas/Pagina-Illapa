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
  const decision = event.restored_from ? `Restauración de la versión ${String(event.restored_from)}`
    : event.publication_mode === 'direct' ? 'Publicación directa' : event.publication_mode === 'reviewed' ? 'Publicación revisada' : String(event.action)
  const actor = typeof event.actor_email === 'string' && event.actor_email ? event.actor_email : `usuario #${String(event.actor_id)}`
  const slug = event.next_slug ? ` · Slug: ${String(event.previous_slug ?? '—')} → ${String(event.next_slug)}` : ''
  return `${formatDate(String(event.occurred_at))}: ${decision} · ${actor} · versión ${String(event.version_id)}${slug}`
}

/** HU-07 (RF-22) · Publicaciones de un registro, de la más reciente a la más
 * antigua, a partir de su historial. `current` marca la versión vigente. */
export type PublishedVersion = { version: string; label: string; current: boolean }
export function publishedVersions(history: Record<string, unknown>[] | undefined, currentVersion: string | null | undefined): PublishedVersion[] {
  const seen = new Set<string>(), found: PublishedVersion[] = []
  for (const event of history ?? []) {
    const version = String(event.version_id ?? '')
    if (event.action !== 'publish' || !version || seen.has(version)) continue
    seen.add(version)
    const actor = typeof event.actor_email === 'string' && event.actor_email ? event.actor_email : `usuario #${String(event.actor_id)}`
    const mode = event.publication_mode === 'direct' ? 'publicación directa' : 'publicación revisada'
    found.push({ version, current: version === currentVersion, label: `Versión ${version} · ${formatDate(String(event.occurred_at))} · ${mode} · ${actor}` })
  }
  return found
}

/** Por qué no se puede restaurar ahora; `null` si se puede. */
export function restoreBlocked(input: { allowed: boolean; state: string | null | undefined; dirty: boolean; archived: boolean }): string | null {
  if (!input.allowed) return 'Su cuenta no tiene permiso para editar esta página.'
  if (input.archived) return 'El sitio está archivado.'
  if (input.state === 'in-review' || input.state === 'approved') return 'La página tiene una revisión en curso: devuélvala a borrador antes de restaurar.'
  if (input.dirty) return 'Hay cambios sin guardar: guárdelos o recargue la versión guardada antes de restaurar.'
  return null
}
