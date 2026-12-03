import { PublicReadError } from './query.ts'

/** Bounds the response time even when a driver or filesystem call never settles.
 * The abandoned work keeps its own budget checks and cleanup; its late result or
 * failure is discarded here.
 */
export async function withinDeadline<T>(work: Promise<T>, deadline: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PublicReadError(503)), Math.max(0, deadline - Date.now()))
    })])
  } finally { clearTimeout(timer) }
}
