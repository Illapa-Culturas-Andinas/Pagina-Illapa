/**
 * Avisa a cada despliegue de la web de que el contenido público cambió, para que descarte su
 * caché. Es un aviso sin espera: si una web no responde, verá el cambio al caducar su caché.
 */
export function refreshWebs() {
  const secret = process.env.REVALIDATE_SECRET
  const urls = (process.env.WEB_REVALIDATE_URLS ?? '')
    .split(',')
    .map(url => url.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  if (!secret || !urls.length) return
  // Tras un instante: el hook corre antes de que la transacción del cambio quede confirmada.
  setTimeout(() => {
    for (const url of urls) {
      void fetch(`${url}/api/revalidate/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(3000),
      }).catch(() => {})
    }
  }, 400).unref()
}
