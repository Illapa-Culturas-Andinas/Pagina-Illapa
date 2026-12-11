import { frontendIdentity } from '../../../sites/frontend-identity'
import { sitesById } from '../../../sites/registry'

// HU-00 (RF-03b): el CMS consulta esta ruta al registrar la URL del frontend
// de un sitio. Pública, sin datos sensibles y nunca en caché.
export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json(frontendIdentity(Object.values(sitesById)), { headers: { 'Cache-Control': 'no-store' } })
}
