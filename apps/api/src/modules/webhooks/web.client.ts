/**
 * Pide a un despliegue de la web que descarte su caché. Si tarda o no responde se reintenta
 * unas veces; devuelve si lo confirmó. Si no, esa web verá el cambio al caducar su caché.
 */
export async function revalidateWeb(
  url: string,
  secret: string,
  { request = fetch, attempts = 3, pauseMs = 1500, timeoutMs = 10_000 } = {},
): Promise<boolean> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await request(`${url}/api/revalidate/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (response.ok) return true
    } catch {
      /* la web no respondió a tiempo: se reintenta */
    }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, pauseMs))
  }
  return false
}
