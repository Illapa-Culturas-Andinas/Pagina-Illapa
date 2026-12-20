import { AsyncLocalStorage } from 'node:async_hooks'
import type { Span } from '@opentelemetry/api'

/** Lo que se usa del registro: una línea JSON por suceso, con sus campos y un mensaje fijo. */
export interface Log {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
  error(fields: object, message: string): void
}

/** Lo que acompaña a una petición mientras se atiende: su registro (con su identificador) y su traza. */
export interface RequestScope {
  log: Log
  span?: Span
}

const quiet: Log = { info() {}, warn() {}, error() {} }
let base: Log = quiet

export const requestScope = new AsyncLocalStorage<RequestScope>()

/** El registro del proceso, para lo que ocurre fuera de una petición. Lo fija el arranque. */
export function setLog(log: Log | null): void {
  base = log ?? quiet
}

/**
 * El registro que toca: dentro de una petición, el suyo (cada línea lleva su identificador);
 * fuera, el del proceso. Nunca se registran cuerpos, credenciales ni datos de quien escribe.
 */
export const log = (): Log => requestScope.getStore()?.log ?? base

/** Un error reducido a lo que sirve para diagnosticar, sin el mensaje de terceros que pueda llevar datos. */
export const failure = (error: unknown) =>
  error instanceof Error ? { error: error.name, stack: error.stack } : { error: typeof error }
