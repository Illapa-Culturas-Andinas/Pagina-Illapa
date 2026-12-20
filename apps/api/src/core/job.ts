/**
 * Trabajo periódico en segundo plano. Si una vuelta falla, `failed` deja constancia y se reintenta
 * en la siguiente; no mantiene vivo el proceso. Devuelve cómo detenerlo.
 */
export function every(ms: number, task: () => Promise<void>, failed: (error: unknown) => void): () => void {
  const timer = setInterval(() => void task().catch(failed), ms)
  timer.unref()
  return () => clearInterval(timer)
}
