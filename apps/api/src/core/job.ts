/**
 * Trabajo periódico en segundo plano. Si una vuelta falla, `failed` deja constancia y se reintenta
 * en la siguiente; no mantiene vivo el proceso. Devuelve cómo detenerlo.
 */
/** Una hora: cada cuánto corren los trabajos de limpieza. */
export const hourMs = 60 * 60 * 1000

/**
 * Lo mismo, como proveedor de un módulo: arranca con él y se detiene con él. Sin tarea, no hace nada.
 */
export function recurring(ms: number, task: (() => Promise<unknown>) | null, failed: (error: unknown) => void) {
  let stop: (() => void) | undefined
  return {
    onModuleInit() {
      if (task) stop = every(ms, async () => void (await task()), failed)
    },
    onModuleDestroy() {
      stop?.()
    },
  }
}

export function every(ms: number, task: () => Promise<void>, failed: (error: unknown) => void): () => void {
  const timer = setInterval(() => void task().catch(failed), ms)
  timer.unref()
  return () => clearInterval(timer)
}
