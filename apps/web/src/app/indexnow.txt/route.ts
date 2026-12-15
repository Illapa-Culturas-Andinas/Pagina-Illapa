/**
 * Clave de IndexNow de este sitio. El CMS avisa a los buscadores de cada publicación y estos
 * comprueban aquí que el aviso viene de quien controla el dominio. Sin clave, no existe.
 */
export function GET() {
  const key = process.env.INDEXNOW_KEY?.trim() ?? ''
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) return new Response(null, { status: 404 })
  return new Response(key, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
