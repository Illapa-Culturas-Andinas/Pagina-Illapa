/**
 * Modelo de las entradas del historial visitadas por esta pestaña.
 *
 * `popstate` no indica cuántas entradas se recorrieron ni en qué dirección. Cada
 * entrada creada por `pushState` recibe una clave propia dentro de `history.state`
 * (se conserva íntegro el estado que aporta Next.js; solo se añade una clave) y
 * `replaceState` la mantiene. Con ella, un recorrido se resuelve de forma exacta
 * aunque la misma dirección se repita. La guardia puede así devolver el navegador
 * a la entrada del formulario con `history.go(delta)`, sin `pushState` y sin
 * descartar entradas posteriores.
 *
 * Una entrada sin clave (anterior a la instalación del modelo, o creada fuera de
 * él) se identifica por su dirección; si no se conoce, un paso atrás.
 */
export type Entry = { href: string; key: string | null }
export const entryKey = '__illapaEntry'

export class HistoryModel {
  entries: Entry[]
  index = 0
  /** Entrada que ocupaba el navegador justo antes del último recorrido. */
  previous = 0
  constructor(href: string, key: string | null = null) { this.entries = [{ href, key }] }

  push(href: string, key: string | null = null) { this.entries = [...this.entries.slice(0, this.index + 1), { href, key }]; this.index = this.entries.length - 1 }
  replace(href: string, key: string | null = this.entries[this.index].key) { this.entries[this.index] = { href, key } }

  /** Registra un recorrido ya realizado por el navegador y devuelve su desplazamiento. */
  settle(href: string, key: string | null = null): number {
    this.previous = this.index
    if (key !== null) {
      const at = this.entries.findIndex(entry => entry.key === key)
      if (at >= 0) { const delta = at - this.index; this.index = at; this.entries[at].href = href; return delta }
    }
    for (let distance = 1; distance < this.entries.length; distance++) {
      for (const at of [this.index - distance, this.index + distance]) {
        if (at >= 0 && at < this.entries.length && this.entries[at].key === null && this.entries[at].href === href) { const delta = at - this.index; this.index = at; return delta }
      }
    }
    if (this.entries[this.index].href === href && this.entries[this.index].key === null) return 0
    // Entrada no registrada: un paso atrás.
    // At the first registered entry the new one goes in front: the previous position shifts by one.
    if (this.index === 0) { this.entries.unshift({ href, key }); this.previous = 1 } else { this.index -= 1; this.entries[this.index] = { href, key } }
    return -1
  }
}

const registry = Symbol.for('illapa.historyModel')
type Holder = { [registry]?: HistoryModel }
let counter = 0
const newKey = () => `${Date.now().toString(36)}.${(++counter).toString(36)}`
const currentKey = (): string | null => (window.history.state as Record<string, unknown> | null)?.[entryKey] as string | undefined ?? null
const stamp = (state: unknown, key: string) => state !== null && typeof state === 'object' ? { ...(state as object), [entryKey]: key } : { [entryKey]: key }

/** Una sola instalación por documento: los envoltorios no se apilan ni se retiran. */
export function sharedHistoryModel(): HistoryModel {
  const holder = window.history as unknown as Holder
  const existing = holder[registry]
  if (existing) return existing
  const nativePush = window.history.pushState, nativeReplace = window.history.replaceState
  let first = currentKey()
  if (first === null) { first = newKey(); nativeReplace.call(window.history, stamp(window.history.state, first), '') }
  const model = new HistoryModel(window.location.href, first)
  window.history.pushState = function (this: History, state: unknown, title: string, url?: string | URL | null) {
    const key = newKey()
    nativePush.call(this, stamp(state, key), title, url); model.push(window.location.href, key)
  }
  window.history.replaceState = function (this: History, state: unknown, title: string, url?: string | URL | null) {
    const key = currentKey() ?? model.entries[model.index].key ?? newKey()
    nativeReplace.call(this, stamp(state, key), title, url); model.replace(window.location.href, key)
  }
  // Permanente y registrado antes que cualquier guardia: el modelo ya está
  // actualizado cuando la guardia decide. Los eventos sintéticos no son recorridos.
  window.addEventListener('popstate', event => {
    if (event.isTrusted) model.settle(window.location.href, (event.state as Record<string, unknown> | null)?.[entryKey] as string | undefined ?? null)
  }, true)
  holder[registry] = model
  return model
}
