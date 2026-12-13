import {
  frontendIdentityKind, frontendIdentityVersion, isFrontendIdentityV1, type FrontendIdentityV1,
} from '../../../../packages/contracts/frontend-identity-v1.ts'

type DeclaredSite = { readonly id: string; readonly legacyPrefix: string }

/** HU-00: lo que este despliegue declara servir. Función pura (sin imports del
 * registro) para poder probarla con datos inyectados; la ruta
 * `/api/identity/` le pasa `sitesById`. Falla si el registro no cumple el
 * contrato: es preferible no responder que declarar una identidad inválida. */
export function frontendIdentity(sites: Iterable<DeclaredSite>): FrontendIdentityV1 {
  const identity = {
    kind: frontendIdentityKind, version: frontendIdentityVersion,
    sites: Array.from(sites, site => ({ siteId: site.id, basePath: site.legacyPrefix })),
  }
  if (!isFrontendIdentityV1(identity)) throw new Error('El registro de sitios no cumple el contrato de identidad del frontend')
  return identity
}
