/**
 * Modelo ligero de las entradas del historial visitadas por esta pestaña.
 *
 * `popstate` no indica cuántas entradas se recorrieron ni en qué dirección. El
 * modelo se alimenta de `pushState`/`replaceState` (que solo observa: no cambia
 * argumentos ni estado) y resuelve cada recorrido por dirección. Con él, la
 * guardia puede devolver el navegador a la entrada del formulario con
 * `history.go(delta)`, sin `pushState` y sin descartar entradas posteriores.
 *
 * Limitación conocida: una entrada creada antes de que el modelo existiera (o
 * por otra pestaña del mismo historial) solo se conoce al visitarla; un
 * recorrido hacia una entrada desconocida se interpreta como un paso atrás.
 */
export class HistoryModel {
  entries: string[]
  index = 0
  /** Entrada que ocupaba el navegador justo antes del último recorrido. */
  previous = 0
  constructor(href: string) { this.entries = [href] }

  push(href: string) { this.entries = [...this.entries.slice(0, this.index + 1), href]; this.index = this.entries.length - 1 }
  replace(href: string) { this.entries[this.index] = href }

  /** Registra un recorrido ya realizado por el navegador y devuelve su desplazamiento. */
  settle(href: string): number {
    this.previous = this.index
    for (let distance = 1; distance < this.entries.length; distance++) {
      for (const at of [this.index - distance, this.index + distance]) {
        if (at >= 0 && at < this.entries.length && this.entries[at] === href) { const delta = at - this.index; this.index = at; return delta }
      }
    }
    if (this.entries[this.index] === href) return 0
    // Entrada no registrada: un paso atrás.
    if (this.index === 0) this.entries.unshift(href); else this.index -= 1
    this.entries[this.index] = href
    return -1
  }
}

const registry = Symbol.for('illapa.historyModel')
type Holder = { [registry]?: HistoryModel }

/** Una sola instalación por documento: los envoltorios no se apilan ni se retiran. */
export function sharedHistoryModel(): HistoryModel {
  const holder = window.history as unknown as Holder
  const existing = holder[registry]
  if (existing) return existing
  const model = new HistoryModel(window.location.href)
  const nativePush = window.history.pushState, nativeReplace = window.history.replaceState
  window.history.pushState = function (this: History, ...args: Parameters<History['pushState']>) {
    nativePush.apply(this, args); model.push(window.location.href)
  }
  window.history.replaceState = function (this: History, ...args: Parameters<History['replaceState']>) {
    nativeReplace.apply(this, args); model.replace(window.location.href)
  }
  // Permanente y registrado antes que cualquier guardia: el modelo ya está
  // actualizado cuando la guardia decide. Los eventos sintéticos (el reenvío al
  // router tras descartar) no son recorridos del navegador.
  window.addEventListener('popstate', event => { if (event.isTrusted) model.settle(window.location.href) }, true)
  holder[registry] = model
  return model
}
