/**
 * Trabajo periódico en segundo plano. Si una vuelta falla, se reintenta en la siguiente;
 * no mantiene vivo el proceso. Devuelve cómo detenerlo.
 */
export function every(ms: number, task: () => Promise<void>): () => void {
  const timer = setInterval(() => void task().catch(() => {}), ms)
  timer.unref()
  return () => clearInterval(timer)
}
